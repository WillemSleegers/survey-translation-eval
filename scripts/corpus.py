"""Load, write and validate the corpus JSON files, and build pairs.json from them.

    python3 scripts/corpus.py            validate every program folder, and check that
                                         formatting and pairs.json are up to date
    python3 scripts/corpus.py --format   also rewrite items.json and surveys.json in
                                         canonical formatting and regenerate pairs.json
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'corpus'
PLACEHOLDER = re.compile(r'\[[^\]]+\]')
ANSWER_TYPES = {'choice', 'numeric', 'open'}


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
    seen = set()
    for item in items:
        records = [item] + item.get('translations', [])
        for r in records:
            iid = r.get('item_id', '?')
            for field in ('item_id', 'survey_id', 'question_text', 'response_options', 'instructions', 'notes'):
                if field not in r:
                    err(iid, f'missing {field}')
            if iid in seen:
                err(iid, 'duplicate item_id')
            seen.add(iid)
            if r.get('survey_id') not in surveys:
                err(iid, f'unknown survey_id {r.get("survey_id")}')
        for field in ('question_number', 'answer_type'):
            if field not in item:
                err(item['item_id'], f'missing {field}')
        if item.get('answer_type') not in ANSWER_TYPES:
            err(item['item_id'], f'answer_type must be one of {sorted(ANSWER_TYPES)}')
        used = set(PLACEHOLDER.findall(' '.join(item.get(f) or '' for f in ('stem', 'question_text'))))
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
                for field in ('question_text', 'response_options'):
                    if field not in faithful:
                        err(tid, f'faithful missing {field}')
                extra = set(faithful) - {'question_text', 'response_options', 'stem', 'instructions'}
                if extra:
                    err(tid, f'unexpected faithful fields {sorted(extra)}')
                if len(faithful.get('response_options', [])) != len(item['response_options']):
                    err(tid, 'faithful response option count differs from source')
            if bool(item.get('stem')) != bool(t.get('stem')):
                err(tid, 'stem present on only one side')
            if item.get('answer_type') == 'choice' and len(item['response_options']) != len(t['response_options']):
                err(tid, 'response option count differs from source')
            fills = surveys.get(t['survey_id'], {}).get('placeholders', {})
            for ph in used - fills.keys():
                err(tid, f'no fill for {ph} in {t["survey_id"]} placeholders')
    return items, surveys, errors


def fill(text, fills):
    """Fill placeholders, capitalising a fill that starts a sentence."""
    def sub(m):
        value = fills.get(m.group(), m.group())
        at_start = not text[:m.start()].strip() or re.search(r'[.?!…]\s+$', text[:m.start()])
        return value[:1].upper() + value[1:] if at_start else value
    return PLACEHOLDER.sub(sub, text)


def build_pairs(program, items, surveys):
    """One record per source–translation pair, with the source's placeholders filled in
    from the translation's fielding, so either side can be compared as is."""
    text_fields = ('stem', 'question_text', 'response_options', 'instructions')
    pairs = []
    for item in items:
        source_survey = surveys[item['survey_id']]
        for t in item.get('translations', []):
            target_survey = surveys[t['survey_id']]
            fills = target_survey.get('placeholders', {})
            raw = ' '.join(item.get(f) or '' for f in ('stem', 'question_text', 'instructions', 'translator_guidance'))
            raw += ' ' + ' '.join(item['response_options'])
            used = {ph: fills[ph] for ph in sorted(set(PLACEHOLDER.findall(raw))) if ph in fills}

            source = {'item_id': item['item_id'], 'survey_id': item['survey_id'],
                      'language': source_survey['language']}
            for f in text_fields + ('translator_guidance',):
                if f not in item:
                    continue
                v = item[f]
                source[f] = [fill(x, fills) for x in v] if isinstance(v, list) else fill(v, fills)
            source['notes'] = item['notes']  # as is: notes may quote the printed wording

            translation = {'item_id': t['item_id'], 'survey_id': t['survey_id'],
                           'language': target_survey['language']}
            if 'country' in target_survey:
                translation['country'] = target_survey['country']
            for f in text_fields + ('notes', 'adapted'):
                if f in t:
                    translation[f] = t[f]

            pair = {'program': program.name}
            for f in ('question_number', 'variable', 'topic', 'answer_type'):
                if f in item:
                    pair[f] = item[f]
            if used:
                pair['placeholders'] = used
            pair['source'] = source
            pair['translation'] = translation
            if 'faithful' in t:
                pair['faithful'] = {f: t['faithful'].get(f, t.get(f)) for f in text_fields
                                    if f in t['faithful'] or f in t}
            pairs.append(pair)
    return pairs


def main():
    fix = '--format' in sys.argv
    errors = []
    for program in programs():
        items, surveys, errs = validate(program)
        errors += errs
        if errs:
            continue
        pairs = build_pairs(program, items, surveys)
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
