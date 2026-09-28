# Corpus schema

The corpus is split into one folder per survey program, e.g. `corpus/ess/`. Each program
folder has the same three files:

- `surveys.json` — one record per fielding: a program/round administered in a particular
  language (and, where relevant, locale). Holds everything that's constant across all
  questions in that fielding: where it came from and under what terms.
- `items.json` — one record per source-language question, with its translation(s) nested
  inside (a source item can have zero, one, or many translations — one per
  language/fielding it was translated into). Holds only what varies per question.
- `pairs.json` — generated from the other two by `python3 scripts/corpus.py --format`; never
  edited by hand. One record per source–translation pair, with the source's placeholders
  filled in, ready to compare. Read this one to use the corpus; edit the other two.

This schema doc applies to every program folder's `surveys.json`/`items.json` alike.

## `surveys.json`

| Field        | Required | Description |
|--------------|----------|-------------|
| `survey_id`  | yes      | Unique across the file. Referenced by `items.json` via `survey_id`. Convention: `<program>_<round>_<language>`, e.g. `ess10_nl`. |
| `program`    | yes      | Short code for the survey program, e.g. `ess`, `issp`, `liss`, `cbs`. |
| `round`      | yes      | Round/wave identifier as the program names it, e.g. `ESS10`, `ISSP2023`. |
| `language`   | yes      | ISO 639-1 code (`en`, `nl`, ...). |
| `country`    | no       | ISO 3166-1 alpha-2, when the program distinguishes locale variants of the same language (e.g. `nl-BE` vs `nl-NL`). |
| `placeholders` | no     | Fills for the source's placeholders, **written in the source language**, for comparing the source against this fielding, e.g. `{"[country]": "the Netherlands", "[nationality]": "Dutch"}`. Absent on source fieldings. See below. |
| `source_url` | yes      | URL to the questionnaire document this fielding was taken from. |
| `license`    | yes      | Short license/terms string covering reuse of this fielding's text, e.g. `CC BY-SA 4.0`. See `sources/programs.md` for what each program allows. |

## `items.json`

Each top-level record is a source-language item. Its `translations` array holds zero or
more translations of it — typically one per language, but nothing stops multiple entries
for the same language (e.g. a retranslation).

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus. Convention: `<program>_<round>_<question_number>_<language>`, lowercased, e.g. `ess10_a4_en`. Uses the position label printed in the questionnaire, so an item can be found in the PDF. |
| `survey_id`        | yes      | `survey_id` of the fielding this item belongs to (see `surveys.json`). |
| `question_number`  | yes      | Position label as printed in the questionnaire, e.g. `A4`. |
| `variable`         | no       | The program's variable name for this item in its data release, e.g. `ppltrst` (ESS: from the round's codebook, not the questionnaire). Stable across rounds, so it links the same question over time. |
| `stem`             | no       | For an item in a battery: the shared introduction read before the battery's items, e.g. `Using this card, please tell me … how much you personally trust each of the institutions I read out. …`. Repeated on every item of the battery, so each item stands alone. |
| `question_text`    | yes      | The question as fielded; for a battery item, only the item itself (`…the police?`). |
| `response_options` | yes      | Array of strings, in order. For `numeric` items, the unit labels of the entry fields (e.g. `["hours", "minutes"]`). Empty array for open-answer questions. |
| `answer_type`      | yes      | `choice` (pick from `response_options`), `numeric` (a number is entered; `response_options` holds the unit labels), or `open` (free text). Applies to every translation too. |
| `instructions`     | yes      | Interviewer/respondent instructions as printed alongside the question, e.g. `CARD 2`. Kept parallel with the translation's `instructions` on purpose, so the two can be compared. `""` when there are none. |
| `translator_guidance` | no    | The program's own guidance on how the item should be rendered in another language, e.g. `'Can't be too careful': need to be wary or always somewhat suspicious.` Source-only, and never a comparison target — a translation has no counterpart to it. Useful as prompt context when asking a model to translate. |
| `topic`            | no       | Free-text, human-readable topic/domain tag, e.g. `Social trust`, `Health`, `Migration`. |
| `notes`            | yes      | Item-specific remarks only, e.g. a departure from the printed text. Not for provenance that `survey_id` already gives. `""` when there is nothing to say. |
| `translations`     | no       | Array of translation objects (see below). Defaults to `[]`. |

### Translation object (inside `translations`)

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus, same convention as above, e.g. `ess10_a4_nl`. |
| `survey_id`        | yes      | `survey_id` of the fielding this translation belongs to. |
| `stem`             | no       | The translated battery stem, as for the source. |
| `question_text`    | yes      | The translated question as fielded. |
| `response_options` | yes      | Array of strings, in order. Empty array for open-answer questions. |
| `instructions`     | yes      | Interviewer/respondent instructions accompanying the translated question. `""` when there are none. |
| `notes`            | yes      | Translation-specific remarks only. `""` when there is nothing to say. |
| `adapted`          | no       | `true` when the fielded translation deliberately departs from a faithful translation of the source (added lead-in, restructured options, extra clarification). Its `notes` then start with `Deliberate adaptation:` and say what changed. The text itself stays as fielded. Absent means not flagged, not verified faithful. |
| `faithful`         | no       | Only on an `adapted` translation: a corpus-authored version with the adaptation undone, for use as a machine-translation reference. See below. |

### Faithful version (inside an adapted translation)

The fielded text stays untouched; `faithful` holds a minimal edit of it that only undoes the
deliberate adaptation, so a faithful translation of the source can be scored against it.
It is written by the corpus, not by the survey program, and reviewed before it is added.
A consumer building MT references takes `faithful` when present and the fielded fields
otherwise.

| Field              | Required | Description |
|--------------------|----------|-------------|
| `question_text`    | yes      | Faithful version of the question. |
| `response_options` | yes      | Faithful version of the options; same count as the source. |
| `stem`             | no       | Only when the stem needed changing; otherwise the fielded `stem` applies. |
| `instructions`     | no       | Only when the instructions needed changing; otherwise the fielded `instructions` apply. |

A translation inherits `topic`, `question_number`, `variable` and `answer_type` from its
parent source item rather than repeating them, and has no `translator_guidance` — that field describes how to reach the translation, so it
only makes sense on the source.

## `pairs.json`

One record per source–translation pair, in `items.json` order. Everything a comparison
needs is in the record, so a consumer doesn't have to join `surveys.json` or fill
placeholders itself. `python3 scripts/corpus.py` fails when the file is out of date.

| Field             | Description |
|-------------------|-------------|
| `program`         | The program folder, e.g. `ess`. |
| `question_number`, `variable`, `topic`, `answer_type` | From the source item; `variable` and `topic` only when it has them. |
| `placeholders`    | The fills used in this pair's source, e.g. `{"[country]": "the Netherlands"}`, so a viewer can mark them. Absent when the source has none. |
| `source`          | The source item: `item_id`, `survey_id`, `language`, `stem` (when present), `question_text`, `response_options`, `instructions`, `translator_guidance` (when present) and `notes`. Placeholders are filled from the translation's fielding in every field except `notes`, which may quote the printed wording. |
| `translation`     | The fielded translation, as in `items.json`: `item_id`, `survey_id`, `language`, `country` (when the fielding has one), `stem` (when present), `question_text`, `response_options`, `instructions`, `notes` and `adapted` (when set). |
| `faithful`        | Only on an adapted translation: its faithful version, complete. Fields the faithful version leaves out are taken from the fielded translation. |

The same record serves either direction: English → Dutch translates `source` and compares
with `faithful` when present, `translation` otherwise; Dutch → English does the reverse.

## Placeholders

Source questions contain placeholders that each fielding fills in:

- source: `...the political system in [country] allows people like you...`
- Dutch:  `...het politieke systeem in Nederland mensen zoals u...`

The placeholder stays in the source on purpose. One source item is shared by every
translation nested under it, so resolving it there would be wrong the moment a second
country is added. The fills live on the **target** fielding instead, as `placeholders` in
`surveys.json`, and they are written in the source language: for Dutch, `[country]` →
`the Netherlands`, not `Nederland`. Filled in, the source reads as the English a faithful
translation into that fielding would start from.

A source compared against a translation has to be filled in first, or a correct
translation looks wrong: a model can't guess the country from the source alone.
`pairs.json` does this (capitalising a fill that starts a sentence), so a consumer reading
it never sees a placeholder outside `notes`.

Placeholders in use:

| Placeholder     | Fill for the Dutch fieldings | Use |
|-----------------|------------------------------|-----|
| `[country]`     | `the Netherlands`            | The country as a noun. |
| `[nationality]` | `Dutch`                      | The country as an adjective: `the [nationality] government`, `most [nationality] people`. |
| `[month/year]`  | `March 2021`                 | ESS10 B13: date of the last national election. |
| `[national parliament]` | `parliament`        | ISSP 2014 Q41–42: the national legislature (printed as `[appropriate national legislature]`). |

The corpus may reword around a placeholder so it reads grammatically once filled. A
program's own placeholder is normalised to these names (ISSP `(COUNTRY)` → `[country]`),
and a possessive like `[country]’s parliament` becomes `the [nationality] parliament`. Each
reworded item's `notes` gives the wording as printed.

## Transcription conventions

Text is transcribed verbatim from the questionnaire PDF, including its typography (curly
quotes, `…`), with these exceptions:

- **Section intros are left out.** Transitional lines read at the start of a section or
  question block (`Now we want to ask a few questions about politics and government.`)
  belong to no single item. A battery's stem is not an intro and is kept in `stem`.
- **Routing is left out.** Filter and skip text (`ASK ALL`, `VRAAG IEDEREEN`, `GO TO A4`)
  is CAPI logic, not something said or shown to anyone.
- **Footnote markers are removed.** A superscript number in the source (`careful2`) points
  to a translator footnote; the footnote text goes to `translator_guidance`, verbatim, one
  footnote per line.
- **Answer codes are left out, except on 0–10 scales.** Scale items list every point, and
  the two endpoints carry their anchor label joined with a spaced en-dash:
  `0 – You can’t be too careful`, `1`, … `10 – Most people can be trusted`. On the showcard
  these are laid out, not punctuated; the dash is a corpus convention.
- **Non-substantive options are kept only when the respondent sees them.** `(Refusal)` and
  `(Don't know)` in an interviewer-administered instrument (ESS), or codes a web script
  hides (Eurobarometer `HIDESPECIAL`), are left out. A printed `Can't choose` box in a
  self-completion questionnaire (ISSP) is kept.
- **Placeholders may be restored or reworded.** When the only English text available is one
  country's version, the country name is replaced with a placeholder; see Placeholders.
  The item's `notes` say so.
- **Read-out options keep their punctuation.** Where the interviewer reads options as the
  end of the question (`are you… READ OUT…` → `very interested,` … `or, not at all
  interested?`), the commas and question mark are part of what is said and are kept.
- **Multiple instructions are separated by a newline**, in printed order.
- **Grid layout is flattened.** A column header stacked over several lines is joined with
  spaces (`Nu Lid` / `Actieve deelname` → `Nu Lid Actieve deelname`), and a bulleted list
  inside a question is run into the sentence.
- **Battery instructions are per item.** The first item carries the stem's instructions
  (`CARD 9`, `READ OUT…`); later items carry the reminder printed for them
  (`STILL CARD 9 (IF NECESSARY: …) READ OUT…`), without the CAPI `[Display before …]`
  wrapper.

## Notes

- `item_id`, `survey_id`, `question_text`, `response_options` and `instructions` are
  required on every source item and every translation object; `question_number` and
  `answer_type` on every source item.
- `instructions` is parallel across languages and may be compared.
  `translator_guidance` is not, and must not be.
- There is no `issue`/gold-label concept here. If a downstream eval needs labels, it
  establishes them itself after importing an item.
- Where verbatim text would make a pair non-comparable, it is adjusted and the item's
  `notes` say so — see the scope note in the README.
- **Don't expect a literal match.** Fielded translations are adapted for measurement
  equivalence (ESS follows TRAPD), so reordered clauses, a card reference moved to its own
  sentence, or an added clarification are often deliberate. Spotted ones get
  `adapted: true`; don't "fix" them into literal parallels. For a machine-translation
  benchmark that scores against the fielded text, exclude or separately report
  `adapted` pairs.
- `python3 scripts/corpus.py` validates every program folder (required fields, unique IDs,
  option counts, placeholder fills, `adapted` notes) and checks the JSON formatting and
  that `pairs.json` is up to date; `--format` rewrites the formatting and regenerates
  `pairs.json`.
