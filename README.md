# survey-translation-eval

A corpus of real survey questions in multiple languages, sourced from public multilingual
survey programs (and eventually contributed items), plus a dashboard for inspecting it.

No scoring logic lives here. One example script runs a model over the corpus
(`scripts/translate.R`) to show what a benchmark run looks like; scoring is left to the
consumer. Other projects, including [survey-question-eval](https://github.com/) (LLM
issue-detection benchmark), pull items from it as needed. The intended use is to compare a
model's translation of a source item against the officially fielded one, so this repo's job
is to make that pair available and comparable.

## Structure

```
corpus/
  schema.md        Field-by-field description of items.json / surveys.json / pairs.json
  ess/             European Social Survey
    items.json     One record per question, translation(s) nested inside
    surveys.json   One record per fielding (program/round/language)
    pairs.json     Generated: one ready-to-compare record per source–translation pair
  eb/              Eurobarometer (same three files)
  issp/            International Social Survey Programme (same three files)
sources/
  programs.md      Survey programs used, what's available, and their licensing terms
dashboard/         Vite + React app for browsing the corpus
scripts/
  corpus.py        Validate and format the corpus JSON, and generate pairs.json
                   (python3 scripts/corpus.py [--format])
  translate.R      Example benchmark run: translate every item with a local model (LM Studio)
runs/              Output of translate.R, one folder per run (run.json + translations.json)
```

## Dashboard

A browse-and-compare view, grouped by source → target fielding: source and translation
side by side, response options aligned by position so a shifted or missing option is visible
at a glance. Filter by topic and language and search across question text and IDs; matches
are highlighted. `[country]` placeholders are filled in from the target fielding and marked.

```sh
cd dashboard
pnpm install
pnpm dev
```

It discovers program folders automatically, so a new `corpus/<program>/` shows up without
touching the dashboard code.

## Scope

- Real questions from real survey programs, not synthetic items.
- Each survey program has its own folder under `corpus/`. A source-language question and
  its translation(s) are kept as separate records (each with its own `item_id`), nested
  under the source item rather than merged — a translation is not assumed to preserve
  every property of the original (wording, difficulty, connotation can shift).
- Every item records where it came from (`source_url`) and under what terms
  (`license`), so downstream reuse is traceable per item, not just per program.
- **Items are sourced from real questionnaires but are not necessarily verbatim.** Where
  the original documents make a source and its translation non-comparable — for example
  when the source carries translator-facing glosses that no national instrument contains —
  the text is adjusted so the pair can be compared. Adjustments serve translation
  comparison, not fidelity to the original PDF. Treat this corpus as a derived work, and
  go to `source_url` if you need the questionnaire exactly as published.

## Status

See `sources/programs.md` for candidate sources and `corpus/schema.md` for the item
format.
