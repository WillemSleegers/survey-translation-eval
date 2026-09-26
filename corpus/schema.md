# Corpus schema

The corpus is split into one folder per survey program, e.g. `corpus/ess/`. Each program
folder has the same two files:

- `surveys.json` — one record per fielding: a program/round administered in a particular
  language (and, where relevant, locale). Holds everything that's constant across all
  questions in that fielding: where it came from and under what terms.
- `items.json` — one record per source-language question, with its translation(s) nested
  inside (a source item can have zero, one, or many translations — one per
  language/fielding it was translated into). Holds only what varies per question.

This schema doc applies to every program folder's `surveys.json`/`items.json` alike.

## `surveys.json`

| Field        | Required | Description |
|--------------|----------|-------------|
| `survey_id`  | yes      | Unique across the file. Referenced by `items.json` via `survey_id`. Convention: `<program>_<round>_<language>`, e.g. `ess10_nl`. |
| `program`    | yes      | Short code for the survey program, e.g. `ess`, `issp`, `liss`, `cbs`. |
| `round`      | yes      | Round/wave identifier as the program names it, e.g. `ESS10`, `ISSP2023`. |
| `language`   | yes      | ISO 639-1 code (`en`, `nl`, ...). |
| `country`    | no       | ISO 3166-1 alpha-2, when the program distinguishes locale variants of the same language (e.g. `nl-BE` vs `nl-NL`). |
| `country_name` | no     | The country's name as written in this fielding's language, e.g. `Nederland`. Used to resolve the `[country]` placeholder (see below). Absent on master/source questionnaires, which aren't fielded in any one country. |
| `source_url` | yes      | URL to the questionnaire document this fielding was taken from. |
| `license`    | yes      | Short license/terms string covering reuse of this fielding's text, e.g. `CC BY-SA 4.0`. See `sources/programs.md` for what each program allows. |

## `items.json`

Each top-level record is a source-language item. Its `translations` array holds zero or
more translations of it — typically one per language, but nothing stops multiple entries
for the same language (e.g. a retranslation).

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus. Convention: `<program>_<round>_<short_name>_<language>`, e.g. `ess10_trstplc_en`, where `<short_name>` is the program's own variable/item name if it has one. |
| `survey_id`        | yes      | `survey_id` of the fielding this item belongs to (see `surveys.json`). |
| `question_text`    | yes      | The question as fielded. |
| `response_options` | yes      | Array of strings, in order. Empty array for open-answer questions. |
| `instructions`     | no       | Interviewer/respondent instructions that were actually administered, e.g. `Showcard 2 used.` Kept parallel with the translation's `instructions` on purpose, so the two can be compared. Defaults to `""`. |
| `translator_guidance` | no    | The program's own guidance on how the item should be rendered in another language, e.g. `'Can't be too careful': need to be wary or always somewhat suspicious.` Source-only, and never a comparison target — a translation has no counterpart to it. Useful as prompt context when asking a model to translate. |
| `topic`            | no       | Free-text, human-readable topic/domain tag, e.g. `Social trust`, `Health`, `Migration`. |
| `notes`            | no       | Anything else worth recording about this specific item (e.g. a program's own annotation on it). Defaults to `""`. |
| `translations`     | no       | Array of translation objects (see below). Defaults to `[]`. |

### Translation object (inside `translations`)

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus, same convention as above, e.g. `ess10_trstplc_nl`. |
| `survey_id`        | yes      | `survey_id` of the fielding this translation belongs to. |
| `question_text`    | yes      | The translated question as fielded. |
| `response_options` | yes      | Array of strings, in order. Empty array for open-answer questions. |
| `instructions`     | no       | Interviewer/respondent instructions accompanying the translated question, if any. Defaults to `""`. |
| `notes`            | no       | Anything else worth recording about this specific translation. Defaults to `""`. |

A translation inherits `topic` from its parent source item rather than repeating it, and
has no `translator_guidance` — that field describes how to reach the translation, so it
only makes sense on the source.

## Placeholders

Source questions may contain a placeholder that each fielding fills in, most commonly
`[country]`:

- source: `...the political system in [country] allows people like you...`
- Dutch:  `...het politieke systeem in Nederland mensen zoals u...`

The placeholder stays unresolved in the source on purpose. One source item is shared by
every translation nested under it, so resolving it there would be wrong the moment a
second country is added. The resolution lives on the fielding instead, as
`country_name` in `surveys.json`.

A consumer comparing a source against a translation should substitute first, using the
**target** fielding's `country_name`. Skipping this step makes a correct translation look
wrong, because the model has no way to guess the country from the source alone.

## Notes

- `item_id`, `survey_id`, `question_text` and `response_options` are required on every
  source item and every translation object.
- `instructions` is parallel across languages and may be compared.
  `translator_guidance` is not, and must not be.
- There is no `issue`/gold-label concept here. If a downstream eval needs labels, it
  establishes them itself after importing an item.
- Text is not necessarily verbatim from the source PDF — see the scope note in the
  README, and `issues.md` in each program folder for known departures.
