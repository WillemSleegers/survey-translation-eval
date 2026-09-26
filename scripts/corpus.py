"""Load, write and validate the corpus JSON files.

    python3 scripts/corpus.py            validate every program folder
    python3 scripts/corpus.py --format   also rewrite files in canonical formatting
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


def main():
    fix = '--format' in sys.argv
    errors = []
    for program in programs():
        items, surveys, errs = validate(program)
        errors += errs
        for name, data in (('items.json', items), ('surveys.json', list(surveys.values()))):
            path = program / name
            if path.read_text() != dumps(data):
                if fix:
                    dump(data, path)
                else:
                    errors.append(f'{program.name}/{name}: not canonically formatted (run with --format)')
    print('\n'.join(errors) or 'corpus OK')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
