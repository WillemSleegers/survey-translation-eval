"""Load, write and validate the corpus JSON files. Records are checked against
corpus/schema.yaml (needs PyYAML).

    python3 scripts/corpus.py            validate every program folder, and check that
                                         its files are canonically formatted
    python3 scripts/corpus.py --format   also rewrite survey.json and briefs.json in
                                         canonical formatting, and number the own
                                         survey's questions
"""
import json
import re
import sys
from pathlib import Path

import yaml


# The corpus files are UTF-8 with LF line endings, whatever the platform's default
def read(path):
    return Path(path).read_text(encoding='utf-8')


def write(path, text):
    Path(path).write_text(text, encoding='utf-8', newline='\n')


ROOT = Path(__file__).resolve().parent.parent / 'corpus'
SCHEMA = yaml.safe_load(read(ROOT / 'schema.yaml'))
PLACEHOLDER = re.compile(r'\[[^\]]+\]')
KINDS = set(SCHEMA['records']['element']['fields']['kind']['values'])
# Programs whose questionnaire we write ourselves: the own survey and the test survey. We
# add and move their elements, so --format numbers their questions; they have no source
# document; and their translations are references written for the corpus.
OWN = {'own', 'test'}


def dumps(obj):
    """JSON with 2-space indent and arrays of plain strings kept on one line."""
    s = json.dumps(obj, ensure_ascii=False, indent=2)
    s = re.sub(r'\[\n\s+((?:"(?:[^"\\]|\\.)*",?\n\s+)*"(?:[^"\\]|\\.)*")\n\s+\]',
               lambda m: '[' + ', '.join(x.strip().rstrip(',') for x in m.group(1).split('\n')) + ']', s)
    return s + '\n'


def dump(obj, path):
    write(path, dumps(obj))


def programs():
    return sorted(p for p in ROOT.iterdir() if (p / 'survey.json').exists())


def check_record(record, name, err, where, kind=None):
    """Check a record against its fields in schema.yaml: no unknown fields, the required
    ones present (for an element and its translations, by kind), and each of its type."""
    if not isinstance(record, dict):
        err(where, f'must be an object ({name})')
        return
    fields = SCHEMA['records'][name]['fields']
    if 'kind' in fields:
        kind = record.get('kind')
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


def language_code(tag):
    """The ISO 639-1 part of a BCP 47 tag: `en` of `en-GB`."""
    return (tag or '').split('-')[0]


def load_briefs(program):
    """The program's briefs: for each version translated into, what a translation into
    it is given. A program without any has no briefs.json."""
    path = program / 'briefs.json'
    return json.loads(read(path)) if path.exists() else []


def validate(program):
    errors = []
    err = lambda where, msg: errors.append(f'{program.name}/{where}: {msg}')
    survey = json.loads(read(program / 'survey.json'))
    sid = survey.get('survey_id', '?')
    blocks = survey.get('blocks', [])
    items = [item for block in blocks for item in block.get('items', [])]
    briefs = load_briefs(program)
    if program.name in OWN:
        number_questions(items)
    check_record(survey, 'survey', err, sid)

    # Briefs: at most one per language that items are translated into
    translated = {t.get('language') for item in items for t in item.get('translations', [])}
    for i, brief in enumerate(briefs):
        where = f'briefs.json[{i}]'
        check_record(brief, 'brief', err, where)
        if language_code(brief.get('target_language')) not in translated:
            err(where, f'no item is translated into {brief.get("target_language")}')
        terms = [e.get('term') for e in brief.get('glossary', []) if isinstance(e, dict)]
        if len(set(terms)) != len(terms):
            err(where, 'duplicate term in glossary')
        if not all(PLACEHOLDER.fullmatch(k) for k in brief.get('placeholders', {})):
            err(where, 'every key of placeholders must be a [placeholder]')
    if len(briefs) != len({language_code(b.get('target_language')) for b in briefs}):
        err('briefs.json', 'more than one brief for a language')
    brief_for = {language_code(b.get('target_language')): b for b in briefs}

    seen = set()
    for item in items:
        kind = item.get('kind')
        if kind not in KINDS:
            continue
        for r in [item] + item.get('translations', []):
            if r.get('item_id', '?') in seen:
                err(r.get('item_id', '?'), 'duplicate item_id')
            seen.add(r.get('item_id', '?'))
        used = set(PLACEHOLDER.findall(' '.join(
            [item.get(f) or '' for f in ('stem', 'question_text', 'text', 'instructions')]
            + item.get('response_options', []))))
        languages = set()
        for t in item.get('translations', []):
            tid = t.get('item_id', '?')
            language = t.get('language')
            if language == language_code(survey.get('source_language')):
                err(tid, f'translated into the source language {language}')
            if language in languages:
                err(tid, f'a second translation into {language}')
            languages.add(language)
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
            fills = brief_for.get(language, {}).get('placeholders', {})
            for ph in used - fills.keys():
                err(tid, f'no fill for {ph} in the placeholders of its brief')

    # Blocks: unique, and none empty
    ids = [b.get('block_id') for b in blocks]
    if len(set(ids)) != len(ids):
        err(sid, 'duplicate block_id in blocks')
    for block in blocks:
        if not block.get('items'):
            err(block.get('block_id', '?'), 'a block needs at least one element')
    return survey, briefs, errors


def number_questions(items):
    """Number the questions of a program of OWN in questionnaire order. Consecutive
    questions with the same stem are one battery: one number, with a letter for each item
    (`58a`)."""
    number, stem, letter = 0, '', ''
    for item in items:
        if item.get('kind') != 'question':
            stem, letter = '', ''
            continue
        if item.get('stem') and item['stem'] == stem:
            letter = chr(ord(letter) + 1)
        else:
            number, stem, letter = number + 1, item.get('stem') or '', 'a' if item.get('stem') else ''
        if 'question_number' not in item:
            # A new question: its number goes after kind, where the other questions have it
            fields = list(item.items())
            at = list(item).index('kind') + 1
            item.clear()
            item.update(fields[:at] + [('question_number', '')] + fields[at:])
        item['question_number'] = f'{number}{letter}'


def main():
    fix = '--format' in sys.argv
    errors = []
    for program in programs():
        survey, briefs, errs = validate(program)
        errors += errs
        if errs:
            continue
        files = [('survey.json', survey)]
        if (program / 'briefs.json').exists():
            files.append(('briefs.json', briefs))
        for name, data in files:
            path = program / name
            if not path.exists() or read(path) != dumps(data):
                if fix:
                    dump(data, path)
                else:
                    errors.append(f'{program.name}/{name}: not canonically formatted (run with --format)')
    print('\n'.join(errors) or 'corpus OK')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
