"""Load, write and validate the corpus JSON files, and build each program's pairs.json from them.
Records are checked against corpus/schema.yaml (needs PyYAML).

    python3 scripts/corpus.py            validate every program folder, and check that
                                         formatting and pairs.json are up to date
    python3 scripts/corpus.py --format   also rewrite items.json, surveys.json and
                                         briefs.json in canonical formatting, number the
                                         own survey's questions, and regenerate pairs.json
"""
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent / 'corpus'
SCHEMA = yaml.safe_load((ROOT / 'schema.yaml').read_text())
PLACEHOLDER = re.compile(r'\[[^\]]+\]')
KINDS = set(SCHEMA['records']['element']['fields']['kind']['values'])
# Programs whose questionnaire we write ourselves, the own survey. We add and move their
# elements, so --format numbers their questions and their IDs come from names; they have
# no source document; and their translations are references written for the corpus.
OWN = {'own'}
# A variable name, and an intro's name, in a program of OWN
NAME = re.compile(r'[a-z][a-z0-9_]*')
# How many earlier elements a pair's context.preceding lists
PRECEDING = 5


def dumps(obj):
    """JSON with 2-space indent and arrays of plain strings kept on one line."""
    s = json.dumps(obj, ensure_ascii=False, indent=2)
    s = re.sub(r'\[\n\s+((?:"(?:[^"\\]|\\.)*",?\n\s+)*"(?:[^"\\]|\\.)*")\n\s+\]',
               lambda m: '[' + ', '.join(x.strip().rstrip(',') for x in m.group(1).split('\n')) + ']', s)
    return s + '\n'


def dump(obj, path):
    Path(path).write_text(dumps(obj))


def programs():
    return sorted(p for p in ROOT.iterdir() if (p / 'items.json').exists())


def check_record(record, name, err, where, kind=None):
    """Check a record against its fields in schema.yaml: no unknown fields, the required
    ones present (for an element and its translations, by kind), and each of its type."""
    if not isinstance(record, dict):
        err(where, f'must be an object ({name})')
        return
    fields = SCHEMA['records'][name]['fields']
    for field in sorted(record.keys() - fields.keys()):
        err(where, f'unknown field {field}')
    for field, spec in fields.items():
        if field not in record:
            required = spec.get('required', False)
            if required is True or kind and required == kind:
                err(where, f'missing {field}')
        elif kind and spec.get('kinds') and kind not in spec['kinds']:
            err(where, f'{field} is not allowed on an element of kind {kind}')
        else:
            check_value(record[field], spec, err, where, field, kind)


def check_value(value, spec, err, where, field, kind):
    """Check a field's value against its spec in schema.yaml (see check_record())."""
    if value is None:
        if not spec.get('nullable'):
            err(where, f'{field} must not be null')
        return
    kind_of = spec['type']
    if kind_of == 'string':
        if not isinstance(value, str) or spec.get('nonempty') and not value:
            err(where, f'{field} must be a{" non-empty" if spec.get("nonempty") else ""} string')
        elif 'values' in spec and value not in spec['values']:
            err(where, f'{field} must be one of {spec["values"]}')
    elif kind_of == 'boolean':
        if not isinstance(value, bool):
            err(where, f'{field} must be true or false')
    elif kind_of == 'map':
        if not isinstance(value, dict) or not all(
                isinstance(v, str) and v for v in value.values()):
            err(where, f'{field} must map each key to a non-empty string')
    elif kind_of == 'record':
        check_record(value, spec['record'], err, f'{where} {field}', kind)
    elif kind_of == 'list':
        if not isinstance(value, list):
            err(where, f'{field} must be a list')
        elif spec['of'] == 'string':
            if not all(isinstance(v, str) for v in value):
                err(where, f'{field} must be a list of strings')
        else:
            for i, entry in enumerate(value):
                at = entry.get('item_id') if isinstance(entry, dict) and 'item_id' in entry \
                    else f'{where} {field}[{i}]'
                check_record(entry, spec['of'], err, at, kind)


def load_briefs(program):
    """The program's briefs: for each direction translated, what a translation in that
    direction is given beyond the fieldings themselves. A program without any has no
    briefs.json."""
    path = program / 'briefs.json'
    return json.loads(path.read_text()) if path.exists() else []


def validate(program):
    errors = []
    err = lambda where, msg: errors.append(f'{program.name}/{where}: {msg}')
    surveys = {s['survey_id']: s for s in json.loads((program / 'surveys.json').read_text())}
    items = json.loads((program / 'items.json').read_text())
    briefs = load_briefs(program)
    own = program.name in OWN
    if own:
        number_questions(items)

    source_ids = {item.get('survey_id') for item in items}
    for sid, survey in surveys.items():
        check_record(survey, 'fielding', err, sid)
        if survey.get('source_url', '') is None and not own:
            err(sid, 'source_url is null only in the own survey, which has no source document')
        if sid in source_ids and 'blocks' not in survey:
            err(sid, 'missing blocks (required on a source fielding)')
        if sid not in source_ids and 'blocks' in survey:
            err(sid, 'blocks are only allowed on a source fielding')

    # Briefs: one per direction that items.json translates, at most
    directions = {(item.get('survey_id'), t.get('survey_id'))
                  for item in items for t in item.get('translations', [])}
    for i, brief in enumerate(briefs):
        where = f'briefs.json[{i}]'
        direction = (brief.get('source_survey_id'), brief.get('target_survey_id'))
        check_record(brief, 'brief', err, where)
        if direction not in directions:
            err(where, f'no item is translated from {direction[0]} into {direction[1]}')
        terms = [e.get('term') for e in brief.get('glossary', []) if isinstance(e, dict)]
        if len(set(terms)) != len(terms):
            err(where, 'duplicate term in glossary')
        if not all(PLACEHOLDER.fullmatch(k) for k in brief.get('placeholders', {})):
            err(where, 'every key of placeholders must be a [placeholder]')
    if len(briefs) != len({(b.get('source_survey_id'), b.get('target_survey_id')) for b in briefs}):
        err('briefs.json', 'more than one brief for a direction')
    brief_for = {(b.get('source_survey_id'), b.get('target_survey_id')): b for b in briefs}

    seen = set()
    for item in items:
        kind = item.get('kind')
        check_record(item, 'element', err, item.get('item_id', '?'), kind)
        if kind not in KINDS:
            continue
        for r in [item] + item.get('translations', []):
            iid = r.get('item_id', '?')
            if iid in seen:
                err(iid, 'duplicate item_id')
            seen.add(iid)
            if r.get('survey_id') not in surveys:
                err(iid, f'unknown survey_id {r.get("survey_id")}')
        if own:
            check_stable_ids(item, surveys, err)
        used = set(PLACEHOLDER.findall(' '.join(
            [item.get(f) or '' for f in ('stem', 'question_text', 'text', 'instructions')]
            + item.get('response_options', []))))
        for t in item.get('translations', []):
            tid = t.get('item_id', '?')
            if bool(t.get('adapted')) != t.get('notes', '').startswith('Deliberate adaptation:'):
                err(tid, 'adapted: true and notes starting "Deliberate adaptation:" must go together')
            faithful = t.get('faithful')
            if faithful is not None:
                if not t.get('adapted'):
                    err(tid, 'faithful is only allowed on an adapted translation')
                if kind == 'question' and \
                        len(faithful.get('response_options', [])) != len(item['response_options']):
                    err(tid, 'faithful response option count differs from source')
            if kind == 'question':
                if bool(item.get('stem')) != bool(t.get('stem')):
                    err(tid, 'stem present on only one side')
                if item.get('answer_type') == 'choice' and \
                        len(item['response_options']) != len(t['response_options']):
                    err(tid, 'response option count differs from source')
            fills = brief_for.get((item.get('survey_id'), t['survey_id']), {}).get('placeholders', {})
            for ph in used - fills.keys():
                err(tid, f'no fill for {ph} in the placeholders of its brief')

    # Blocks: every element is in one of its fielding's blocks, each block is one unbroken
    # run of elements, and the blocks list follows questionnaire order with none unused
    for sid in source_ids & surveys.keys():
        declared = [b.get('block_id') for b in surveys[sid].get('blocks', [])]
        if len(set(declared)) != len(declared):
            err(sid, 'duplicate block_id in blocks')
        order = []
        for item in items:
            if item.get('survey_id') != sid:
                continue
            block = item.get('block')
            if block not in declared:
                err(item.get('item_id', '?'), f'block {block!r} is not in {sid} blocks')
            elif not order or order[-1] != block:
                if block in order:
                    err(item['item_id'], f'block {block} is interrupted by another block')
                order.append(block)
        if not errors and order != declared:
            err(sid, 'blocks must list every block used, in questionnaire order')
    return items, surveys, briefs, errors


def stable_id(survey, name):
    """An element's ID in a program of OWN: the survey_id's prefix, the
    name, and the fielding's language (`own2026_age_nl`)."""
    prefix = survey['survey_id'].removesuffix('_' + survey['language'])
    return f"{prefix}_{name}_{survey['language']}"


def check_stable_ids(item, surveys, err):
    """In a program of OWN, a question's ID comes from its variable and
    an intro's from a name of its own after `intro_`, in the source and every translation,
    so that adding or moving an element changes no other element's ID."""
    iid = item.get('item_id', '?')
    if item.get('kind') == 'question':
        name = item.get('variable', '')
        if not NAME.fullmatch(name):
            err(iid, 'a question in the own survey needs a variable '
                     'of lowercase letters, digits and underscores')
            return
    else:
        source = surveys[item['survey_id']]
        language = '_' + source['language']
        name = iid.removeprefix(source['survey_id'].removesuffix(language) + '_').removesuffix(language)
        if not (name.startswith('intro_') and NAME.fullmatch(name)):
            err(iid, 'an intro in the own survey needs an ID '
                     f'{stable_id(source, "intro_<name>")}')
            return
    for r in [item] + item.get('translations', []):
        survey = surveys.get(r.get('survey_id'))
        if survey and r.get('item_id') != stable_id(survey, name):
            err(r.get('item_id', '?'), f'item_id must be {stable_id(survey, name)}')


def number_questions(items):
    """Number the questions of a program of OWN in questionnaire order. Consecutive
    questions with the same stem are one battery: one number, with a letter for each item
    (`58a`)."""
    numbers = {}
    for item in items:
        number, stem, letter = numbers.get(item['survey_id'], (0, '', ''))
        if item.get('kind') != 'question':
            numbers[item['survey_id']] = (number, '', '')
            continue
        if item.get('stem') and item['stem'] == stem:
            letter = chr(ord(letter) + 1)
        else:
            number, stem, letter = number + 1, item.get('stem') or '', 'a' if item.get('stem') else ''
        numbers[item['survey_id']] = (number, stem, letter)
        if 'question_number' not in item:
            # A new question: its number goes after block, where the other questions have it
            fields = list(item.items())
            at = list(item).index('block') + 1
            item.clear()
            item.update(fields[:at] + [('question_number', '')] + fields[at:])
        item['question_number'] = f'{number}{letter}'


def fill(text, fills):
    """Fill placeholders, capitalising a fill that starts a sentence."""
    def sub(m):
        value = fills.get(m.group(), m.group())
        at_start = not text[:m.start()].strip() or re.search(r'[.?!…]\s+$', text[:m.start()])
        return value[:1].upper() + value[1:] if at_start else value
    return PLACEHOLDER.sub(sub, text)


def texts(record, kind, fills=None):
    """One side of a pair. Placeholders are filled in when fills are given."""
    f = (lambda text: fill(text, fills)) if fills is not None else (lambda text: text)
    if kind == 'intro':
        side = {'text': f(record['text'])}
    else:
        side = {'stem': f(record.get('stem') or ''), 'question': f(record['question_text']),
                'options': [f(o) for o in record['response_options']]}
    return {**side, 'instructions': f(record['instructions']), 'page': record.get('page', '')}


def before_after(ids, i, within):
    """The ids around position i that share i's value of within, split at i."""
    if not within[i]:
        return {'before': [], 'after': []}
    same = [j for j in range(len(ids)) if j != i and within[j] == within[i]]
    return {'before': [ids[j] for j in same if j < i], 'after': [ids[j] for j in same if j > i]}


def build_pairs(items, surveys, briefs):
    """The program's source–translation pairs, grouped by fielding pair (source survey →
    target survey). The source's placeholders are filled in from the direction's brief;
    the target is the faithful version where there is one. Each pair's context names the
    other pairs of its group that share its block or page, or precede it."""
    brief_for = {(b['source_survey_id'], b['target_survey_id']): b for b in briefs}
    groups = {}
    for item in items:
        for t in item.get('translations', []):
            key = (item['survey_id'], t['survey_id'])
            brief = brief_for.get(key, {})
            if key not in groups:
                source_survey, target_survey = surveys[item['survey_id']], surveys[t['survey_id']]
                groups[key] = {
                    'source_survey_id': item['survey_id'],
                    'target_survey_id': t['survey_id'],
                    'source_language': source_survey['language'],
                    'target_language': target_survey['language'],
                    'source_mode': source_survey['mode'],
                    'target_mode': target_survey['mode'],
                    'country': target_survey.get('country', ''),
                    'register': target_survey.get('register', ''),
                    'reading_level': target_survey.get('reading_level', ''),
                    'glossary': brief.get('glossary', []),
                    'pairs': [],
                }
            titles = {b['block_id']: b['title'] for b in surveys[item['survey_id']]['blocks']}
            fills = brief.get('placeholders', {})
            groups[key]['pairs'].append({
                'source_id': item['item_id'],
                'target_id': t['item_id'],
                'kind': item['kind'],
                'block': item['block'],
                'block_title': titles[item['block']],
                'topic': item.get('topic', ''),
                'adapted': bool(t.get('adapted')),
                'guidance': fill(item.get('translator_guidance', ''), fills),
                'source': texts(item, item['kind'], fills),
                'target': texts({**t, **t.get('faithful', {})}, item['kind']),
            })
    for group in groups.values():
        pairs = group['pairs']
        ids = [p['source_id'] for p in pairs]
        for i, pair in enumerate(pairs):
            pair['context'] = {
                'block': before_after(ids, i, [p['block'] for p in pairs]),
                'preceding': ids[max(0, i - PRECEDING):i],
                'source_page': before_after(ids, i, [p['source']['page'] for p in pairs]),
                'target_page': before_after(ids, i, [p['target']['page'] for p in pairs]),
            }
    return list(groups.values())


def main():
    fix = '--format' in sys.argv
    errors = []
    for program in programs():
        items, surveys, briefs, errs = validate(program)
        errors += errs
        if errs:
            continue
        pairs = build_pairs(items, surveys, briefs)
        files = [('items.json', items), ('surveys.json', list(surveys.values())),
                 ('pairs.json', pairs)]
        if (program / 'briefs.json').exists():
            files.append(('briefs.json', briefs))
        for name, data in files:
            path = program / name
            if not path.exists() or path.read_text() != dumps(data):
                if fix:
                    dump(data, path)
                else:
                    problem = 'out of date' if name == 'pairs.json' else 'not canonically formatted'
                    errors.append(f'{program.name}/{name}: {problem} (run with --format)')
    print('\n'.join(errors) or 'corpus OK')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
