"""Load, write and validate the corpus JSON files, and build each program's pairs.json from them.

    python3 scripts/corpus.py            validate every program folder, and check that
                                         formatting and pairs.json are up to date
    python3 scripts/corpus.py --format   also rewrite items.json and surveys.json in
                                         canonical formatting, number the questions of a
                                         fielding with generated numbering, and regenerate
                                         pairs.json
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'corpus'
PLACEHOLDER = re.compile(r'\[[^\]]+\]')
KINDS = {'question', 'intro'}
ANSWER_TYPES = {'choice', 'numeric', 'open'}
MODES = {'interviewer', 'web', 'paper', 'mixed'}
# A variable name, and an intro's name, in a fielding whose question numbers are generated
NAME = re.compile(r'[a-z][a-z0-9_]*')
# Fields that belong to one kind of element only
QUESTION_ONLY = {'question_number', 'variable', 'stem', 'question_text', 'response_options',
                 'answer_type'}
INTRO_ONLY = {'text'}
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


def validate(program):
    errors = []
    err = lambda where, msg: errors.append(f'{program.name}/{where}: {msg}')
    surveys = {s['survey_id']: s for s in json.loads((program / 'surveys.json').read_text())}
    items = json.loads((program / 'items.json').read_text())

    for sid, survey in surveys.items():
        if survey.get('mode') not in MODES:
            err(sid, f'mode must be one of {sorted(MODES)}')
        url = survey.get('source_url', '')
        if not (isinstance(url, str) and url or url is None and survey.get('fielded') is False):
            err(sid, 'source_url must be a URL, or null on a fielding with fielded: false')
    source_ids = {item.get('survey_id') for item in items}
    for sid, survey in surveys.items():
        if sid in source_ids and 'blocks' not in survey:
            err(sid, 'missing blocks (required on a source fielding)')
        if sid not in source_ids and 'blocks' in survey:
            err(sid, 'blocks are only allowed on a source fielding')
        if 'numbering' in survey and (survey['numbering'] != 'generated' or sid not in source_ids):
            err(sid, 'numbering must be "generated", and only on a source fielding')
        for field in ('register', 'reading_level'):
            if field in survey and not (isinstance(survey[field], str) and survey[field]):
                err(sid, f'{field} must be a non-empty string')
        glossary = survey.get('glossary', [])
        if not isinstance(glossary, list) or not all(
                isinstance(e, dict) and set(e) == {'term', 'translation'}
                and all(isinstance(v, str) and v for v in e.values()) for e in glossary):
            err(sid, 'glossary must be a list of {term, translation} with non-empty strings')
        elif len({e['term'] for e in glossary}) != len(glossary):
            err(sid, 'duplicate term in glossary')

    seen = set()
    for item in items:
        kind = item.get('kind')
        if kind not in KINDS:
            err(item.get('item_id', '?'), f'kind must be one of {sorted(KINDS)}')
            continue
        text_fields = ('question_text', 'response_options') if kind == 'question' else ('text',)
        other = INTRO_ONLY if kind == 'question' else QUESTION_ONLY
        for r in [item] + item.get('translations', []):
            iid = r.get('item_id', '?')
            for field in ('item_id', 'survey_id', *text_fields, 'instructions', 'notes'):
                if field not in r:
                    err(iid, f'missing {field}')
            for field in sorted(other & r.keys()):
                err(iid, f'{field} is not allowed on an element of kind {kind}')
            if 'page' in r and not (isinstance(r['page'], str) and r['page']):
                err(iid, 'page must be a non-empty string')
            if iid in seen:
                err(iid, 'duplicate item_id')
            seen.add(iid)
            if r.get('survey_id') not in surveys:
                err(iid, f'unknown survey_id {r.get("survey_id")}')
        generated = surveys.get(item.get('survey_id'), {}).get('numbering') == 'generated'
        if generated:
            check_stable_ids(item, surveys, err)
        if kind == 'question':
            for field in ('answer_type',) if generated else ('question_number', 'answer_type'):
                if field not in item:
                    err(item['item_id'], f'missing {field}')
            if item.get('answer_type') not in ANSWER_TYPES:
                err(item['item_id'], f'answer_type must be one of {sorted(ANSWER_TYPES)}')
        used = set(PLACEHOLDER.findall(' '.join(
            [item.get(f) or '' for f in ('stem', 'question_text', 'text', 'instructions')]
            + item.get('response_options', []))))
        for t in item.get('translations', []):
            tid = t['item_id']
            if 'adapted' in t and not isinstance(t['adapted'], bool):
                err(tid, 'adapted must be true or false')
            if bool(t.get('adapted')) != t.get('notes', '').startswith('Deliberate adaptation:'):
                err(tid, 'adapted: true and notes starting "Deliberate adaptation:" must go together')
            faithful = t.get('faithful')
            if faithful is not None:
                if not t.get('adapted'):
                    err(tid, 'faithful is only allowed on an adapted translation')
                for field in text_fields:
                    if field not in faithful:
                        err(tid, f'faithful missing {field}')
                allowed = {*text_fields, 'instructions'} | ({'stem'} if kind == 'question' else set())
                extra = set(faithful) - allowed
                if extra:
                    err(tid, f'unexpected faithful fields {sorted(extra)}')
                if kind == 'question' and \
                        len(faithful.get('response_options', [])) != len(item['response_options']):
                    err(tid, 'faithful response option count differs from source')
            if kind == 'question':
                if bool(item.get('stem')) != bool(t.get('stem')):
                    err(tid, 'stem present on only one side')
                if item.get('answer_type') == 'choice' and \
                        len(item['response_options']) != len(t['response_options']):
                    err(tid, 'response option count differs from source')
            fills = surveys.get(t['survey_id'], {}).get('placeholders', {})
            for ph in used - fills.keys():
                err(tid, f'no fill for {ph} in {t["survey_id"]} placeholders')

    # Blocks: every element is in one of its fielding's blocks, each block is one unbroken
    # run of elements, and the blocks list follows questionnaire order with none unused
    for sid in source_ids & surveys.keys():
        declared = [b.get('block_id') for b in surveys[sid].get('blocks', [])]
        for b in surveys[sid].get('blocks', []):
            if not b.get('block_id') or not b.get('title'):
                err(sid, 'every block needs a block_id and a title')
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
    return items, surveys, errors


def stable_id(survey, name):
    """An element's ID in a fielding with generated numbering: the survey_id's prefix, the
    name, and the fielding's language (`own2026_age_nl`)."""
    prefix = survey['survey_id'].removesuffix('_' + survey['language'])
    return f"{prefix}_{name}_{survey['language']}"


def check_stable_ids(item, surveys, err):
    """In a fielding with generated numbering, a question's ID comes from its variable and
    an intro's from a name of its own after `intro_`, in the source and every translation,
    so that adding or moving an element changes no other element's ID."""
    iid = item.get('item_id', '?')
    if item.get('kind') == 'question':
        name = item.get('variable', '')
        if not NAME.fullmatch(name):
            err(iid, 'a question in a fielding with generated numbering needs a variable '
                     'of lowercase letters, digits and underscores')
            return
    else:
        source = surveys[item['survey_id']]
        language = '_' + source['language']
        name = iid.removeprefix(source['survey_id'].removesuffix(language) + '_').removesuffix(language)
        if not (name.startswith('intro_') and NAME.fullmatch(name)):
            err(iid, 'an intro in a fielding with generated numbering needs an ID '
                     f'{stable_id(source, "intro_<name>")}')
            return
    for r in [item] + item.get('translations', []):
        survey = surveys.get(r.get('survey_id'))
        if survey and r.get('item_id') != stable_id(survey, name):
            err(r.get('item_id', '?'), f'item_id must be {stable_id(survey, name)}')


def number_questions(items, surveys):
    """Number the questions of each fielding with generated numbering in questionnaire
    order. Consecutive questions with the same stem are one battery: one number, with a
    letter for each item (`58a`)."""
    numbers = {}
    for item in items:
        if surveys[item['survey_id']].get('numbering') != 'generated':
            continue
        number, stem, letter = numbers.get(item['survey_id'], (0, '', ''))
        if item['kind'] != 'question':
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


def build_pairs(items, surveys):
    """The program's source–translation pairs, grouped by fielding pair (source survey →
    target survey). The source's placeholders are filled in from the translation's
    fielding; the target is the faithful version where there is one. Each pair's context
    names the other pairs of its group that share its block or page, or precede it."""
    groups = {}
    for item in items:
        for t in item.get('translations', []):
            key = (item['survey_id'], t['survey_id'])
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
                    'glossary': target_survey.get('glossary', []),
                    'pairs': [],
                }
            titles = {b['block_id']: b['title'] for b in surveys[item['survey_id']]['blocks']}
            fills = surveys[t['survey_id']].get('placeholders', {})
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
        items, surveys, errs = validate(program)
        errors += errs
        if errs:
            continue
        number_questions(items, surveys)
        pairs = build_pairs(items, surveys)
        for name, data in (('items.json', items), ('surveys.json', list(surveys.values())),
                           ('pairs.json', pairs)):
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
