---
name: flag-adaptation
description: Flag a fielded translation in the corpus as a deliberate adaptation (adapted true, an explanatory note, and a reviewed faithful version with the adaptation undone), so a machine-translation benchmark can exclude or separate it. Use only when Willem names an item or pastes a translation he thinks departs from a faithful translation of its source — e.g. "/flag-adaptation eb1002_d70_nl", "this translation isn't exact", "mark this one as adapted". Never flag items on your own initiative, not even ones you notice along the way.
---

# Flag a translation as adapted

Willem decides which translations count as adapted. Your job is to locate the pair, describe
the departure precisely, record it, and validate. Do not sweep for other candidates, and do
not flag anything he didn't point at. If you spot a similar case nearby, mention it in one
line at the end and leave it.

## 1. Find the pair

The argument is a translation `item_id` (e.g. `eb1002_d70_nl`), a source `item_id` (then
ask which translation if there is more than one), or pasted text. For pasted text, search
`corpus/*/survey.json` for it:

```sh
grep -rl "<distinctive phrase>" corpus/*/survey.json
```

If nothing or more than one pair matches, ask rather than guess.

## 2. Compare and describe

Read the source element (`stem`, `question_text`, `response_options`, `instructions` for a
question; `text`, `instructions` for an intro) and the translation side by side. Fill the source's placeholders from the target version's
`placeholders` in `briefs.json` first; a filled placeholder is never an adaptation.

Name what the translation does that a faithful translation wouldn't, concretely enough
that a reader can see it without opening the PDF: what was added, dropped, moved or
restructured, quoting the fielded wording. Then say whether meaning and scale are
preserved.

If it looks like a translation error rather than a deliberate choice, say so and ask
Willem before flagging. `adapted` is for deliberate departures, not mistakes; errors are
exactly what the benchmark should catch.

## 3. Draft the faithful version and get approval

Draft a `faithful` version: the fielded Dutch with only the adaptation undone. Keep every
other word of the fielded text; this is a minimal edit, not a fresh translation. Where
the same instrument renders the same source phrase elsewhere, reuse its wording (e.g. ESS10
NL renders "Using this card, …" inline as "Als u deze kaart gebruikt, …" at B26), and say
where it came from.

Show Willem the fielded text, your draft and the note side by side, and **wait for his
approval or corrections before writing anything**. He is the author of record for the
faithful version.

## 4. Record it

On the translation object only:

- `"adapted": true`, placed directly before `notes`.
- `notes` starting with `Deliberate adaptation:` followed by the description, e.g.
  `Deliberate adaptation: adds “Zou u zeggen dat u:” so each response option (“Zeer tevreden bent”, …) completes the sentence. Same content and scale.`
  If `notes` already had item-specific content, keep it after the new sentence.
- `"faithful"` after `notes`, as approved: for a question, `question_text` and
  `response_options` always, `stem` and `instructions` only if they changed; for an intro,
  `text` always, `instructions` only if it changed.

Never change the fielded `question_text`, `response_options`, `stem`, `text` or
`instructions`.

Edit with Python via `scripts/corpus.py` so formatting stays canonical:

```python
import json, sys
sys.path.insert(0, 'scripts')
from corpus import dump
```

## 5. Validate and show

```sh
python3 scripts/corpus.py --format   # also regenerates pairs.json
git diff corpus/
```

Show Willem the diff and the note. Don't commit unless he asks.
