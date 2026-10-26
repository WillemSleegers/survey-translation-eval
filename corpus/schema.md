# Corpus schema

The corpus is split into one folder per survey program, e.g. `corpus/ess/`. Each program
folder has the same three files:

- `surveys.json` — one record per fielding: a program/round administered in a particular
  language (and, where relevant, locale). Holds everything that's constant across all
  questions in that fielding: where it came from and under what terms.
- `items.json` — one record per source-language element (a question or an intro), in
  questionnaire order, with its translation(s) nested inside (a source element can have
  zero, one, or many translations — one per language/fielding it was translated into).
  Holds only what varies per element.
- `pairs.json` — generated from the other two for benchmarking; never edited by hand. See
  below.

This schema doc applies to every program folder's files alike.

## `surveys.json`

| Field        | Required | Description |
|--------------|----------|-------------|
| `survey_id`  | yes      | Unique across the file. Referenced by `items.json` via `survey_id`. Convention: `<program>_<round>_<language>`, e.g. `ess10_nl`. |
| `program`    | yes      | Short code for the survey program, e.g. `ess`, `issp`, `liss`, `cbs`. |
| `round`      | yes      | Round/wave identifier as the program names it, e.g. `ESS10`, `ISSP2023`. |
| `language`   | yes      | ISO 639-1 code (`en`, `nl`, ...). |
| `country`    | no       | ISO 3166-1 alpha-2: the country the fielding is for, when the language alone doesn't say (e.g. `nl-BE` vs `nl-NL`, or English for residents of the Netherlands). A translation prompt names it. |
| `mode`       | yes      | How the fielding is administered: `interviewer` (CAPI/PAPI, read out), `web` (CAWI), `paper` (self-completion), or `mixed` (a source written for several modes). |
| `fielded`    | no       | `false` when the fielding was never administered, e.g. a questionnaire and reference translation written for the corpus. The dashboard then calls the translation the reference. Absent means fielded. |
| `numbering`  | no       | `generated` on a source fielding whose questionnaire we write and change, such as the own survey: `corpus.py --format` numbers its questions, and its IDs come from variable names, so adding or moving an element changes no other element's ID (see `item_id`). Absent means the numbers are printed in the questionnaire. |
| `register`   | no       | The form of address a translation into this fielding uses, as the prompt's register sentence fills it in, e.g. `formal (u)`. Leave it out where the language has no choice of register. |
| `reading_level` | no    | The reading level a translation into this fielding is written at, as a CEFR level, e.g. `B1`. |
| `glossary`   | no       | Terms specific to the country, in the other language of the pair, with the translation a translation into this fielding has to use, as `{"term", "translation"}`, e.g. `{"term": "huurtoeslag", "translation": "housing benefit (huurtoeslag)"}`. The translation keeps the original in parentheses where respondents know the term by its original name. A term can also be a phrase exactly as the questionnaire has it, e.g. `{"term": "WIA- of WAO-uitkering", "translation": "Disability benefit (WIA or WAO)"}`, for terms combined. How one item's wording should be read (e.g. "gevolgd" meaning attended, not completed) is not a term: it goes in the item's `translator_guidance`. Write a term and its translation with the capitals they have in the questionnaire: terms are matched regardless of case, but models copy a translation's case, so a lowercase entry for a response option gives a lowercase option. The translation prompt's system prompt lists the entries whose term occurs in the item, leaving out a term found only within a longer one. |
| `placeholders` | no     | Fills for the source's placeholders, **written in the source language**, for comparing the source against this fielding, e.g. `{"[country]": "the Netherlands", "[nationality]": "Dutch"}`. Absent on source fieldings. See below. |
| `source_url` | yes      | URL to the questionnaire document this fielding was taken from; `null` for a fielding written for the corpus (`fielded: false`), which has none. |
| `license`    | yes      | Short license/terms string covering reuse of this fielding's text, e.g. `CC BY-SA 4.0`. See `sources/programs.md` for what each program allows. |
| `blocks`     | source only | The questionnaire's blocks, in order, as `{"block_id", "title"}`. Required on a source fielding, absent on a translation's. See Blocks below. |

## `items.json`

Each top-level record is a source-language element, in questionnaire order. An element is
of one `kind`:

- `question` — something the respondent answers.
- `intro` — text read out or shown that is not a question and belongs to no single
  question's wording: a section or block introduction (`Now we want to ask a few questions
  about politics and government.`), or a transition between questions. A battery's shared
  introduction is not an intro; it is the battery items' `stem`.

Its `translations` array holds zero or more translations of it — typically one per
language, but nothing stops multiple entries for the same language (e.g. a retranslation).

Fields marked *question* apply to questions only and are not allowed on an intro; `text`
applies to intros only.

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus. Convention: `<program>_<round>_<question_number>_<language>`, lowercased, e.g. `ess10_a4_en`. Uses the position label printed in the questionnaire, so an item can be found in the PDF. An intro, which has no number, takes `intro_` plus the number of the question it precedes: `ess10_intro_b1_en`; a second intro before the same question adds `_2`. In a fielding with `numbering: generated`, a question's ID is built from its `variable` instead, `own2026_voluntary_excess_nl`, and an intro's from a name of its own after `intro_`, `own2026_intro_housing_nl`; translations take the same name, `own2026_voluntary_excess_en`. |
| `survey_id`        | yes      | `survey_id` of the fielding this item belongs to (see `surveys.json`). |
| `kind`             | yes      | `question` or `intro`. Applies to every translation too. |
| `block`            | yes      | `block_id` of the block the element is in (see Blocks). Applies to every translation too. |
| `page`             | no       | The page the element is on in this fielding, as printed (`"3"`), when the document shows layout. See Pages. |
| `question_number`  | question | Position label as printed in the questionnaire, e.g. `A4`. In a fielding with `numbering: generated`, written by `corpus.py --format` and not by hand: questions are numbered in order, and consecutive questions with the same `stem` are one battery, one number with a letter per item (`58a`). A new question can leave it out. |
| `variable`         | no (question) | The program's variable name for this item in its data release, e.g. `ppltrst` (ESS: from the round's codebook, not the questionnaire). Stable across rounds, so it links the same question over time. Required in a fielding with `numbering: generated`, where it makes the `item_id`: lowercase letters, digits and underscores, e.g. `voluntary_excess`. |
| `stem`             | no (question) | For an item in a battery: the shared introduction read before the battery's items, e.g. `Using this card, please tell me … how much you personally trust each of the institutions I read out. …`. Repeated on every item of the battery, so each item stands alone. |
| `question_text`    | question | The question as fielded; for a battery item, only the item itself (`…the police?`). |
| `text`             | intro    | The intro as fielded. |
| `response_options` | question | Array of strings, in order. For `numeric` items, the unit labels of the entry fields (e.g. `["hours", "minutes"]`). Empty array for open-answer questions. |
| `answer_type`      | question | `choice` (pick from `response_options`), `numeric` (a number is entered; `response_options` holds the unit labels), or `open` (free text). Applies to every translation too. |
| `instructions`     | yes      | Interviewer/respondent instructions as printed alongside the element, e.g. `CARD 2`. Kept parallel with the translation's `instructions` on purpose, so the two can be compared. `""` when there are none. |
| `translator_guidance` | no    | The program's own guidance on how the item should be rendered in another language, e.g. `'Can't be too careful': need to be wary or always somewhat suspicious.` Source-only, and never a comparison target — a translation has no counterpart to it. Useful as prompt context when asking a model to translate. A term with a fixed translation in a fielding goes in that fielding's `glossary` instead. |
| `topic`            | no       | Free-text, human-readable topic/domain tag, e.g. `Social trust`, `Health`, `Migration`. |
| `notes`            | yes      | Item-specific remarks only, e.g. a departure from the printed text. Not for provenance that `survey_id` already gives. `""` when there is nothing to say. |
| `translations`     | no       | Array of translation objects (see below). Defaults to `[]`. |

### Translation object (inside `translations`)

| Field              | Required | Description |
|--------------------|----------|-------------|
| `item_id`          | yes      | Unique across the whole corpus, same convention as above, e.g. `ess10_a4_nl`. |
| `survey_id`        | yes      | `survey_id` of the fielding this translation belongs to. |
| `page`             | no       | The page the translation is on in its own fielding, as for the source. |
| `stem`             | no (question) | The translated battery stem, as for the source. |
| `question_text`    | question | The translated question as fielded. |
| `text`             | intro    | The translated intro as fielded. |
| `response_options` | question | Array of strings, in order. Empty array for open-answer questions. |
| `instructions`     | yes      | Interviewer/respondent instructions accompanying the translated element. `""` when there are none. |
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
| `question_text`    | question | Faithful version of the question. |
| `response_options` | question | Faithful version of the options; same count as the source. |
| `text`             | intro    | Faithful version of the intro. |
| `stem`             | no       | Only when the stem needed changing; otherwise the fielded `stem` applies. |
| `instructions`     | no       | Only when the instructions needed changing; otherwise the fielded `instructions` apply. |

A translation inherits `kind`, `block`, `topic`, `question_number`, `variable` and
`answer_type` from its parent source item rather than repeating them, and has no `translator_guidance` — that field describes how to reach the translation, so it
only makes sense on the source.

## `pairs.json`

Generated from the program's `items.json` and `surveys.json` by
`python3 scripts/corpus.py --format`; never edited by hand, and `python3 scripts/corpus.py`
fails when it is out of date. The program's elements ready for benchmarking: one group per
fielding pair (source survey → target survey), each holding one record per
source–translation pair, in questionnaire order.

A group:

| Field             | Description |
|-------------------|-------------|
| `source_survey_id`, `target_survey_id` | The two fieldings (see `surveys.json`). |
| `source_language`, `target_language` | ISO 639-1 codes. |
| `source_mode`, `target_mode` | Each fielding's `mode`. |
| `country`         | The target fielding's `country`; `""` when it has none. |
| `register`, `reading_level` | The target fielding's; `""` when it has none. |
| `glossary`        | The target fielding's; `[]` when it has none. |
| `pairs`           | The group's pairs (below). |

A pair:

| Field             | Description |
|-------------------|-------------|
| `source_id`       | `item_id` of the source element. Identifies the pair within its group. |
| `target_id`       | `item_id` of the translation. |
| `kind`            | `question` or `intro`. |
| `block`, `block_title` | The element's block and that block's title. |
| `topic`           | From the source element; `""` when it has none. |
| `adapted`         | `true` when the fielded translation is a deliberate adaptation. |
| `guidance`        | The source's `translator_guidance`, placeholders filled; `""` when it has none. Context for translating the source, never a comparison target. |
| `source`          | The source element. A question as `stem` (`""` when it has none), `question` and `options` (the response options in order; `[]` for an open question); an intro as `text`. Both kinds also have `instructions` and `page` (`""` when there is none). Placeholders are filled in from the target fielding. |
| `target`          | The translation, in the same shape. Where it is adapted, this is its `faithful` version, so it can serve as the reference. |
| `context`         | The other pairs of the group that a translator could use as context, by `source_id`, in questionnaire order (below). |

`source` and `target` have the same shape and, for a question, the same number of options,
so a model can be given `source` whole, for context, and asked to return that shape; its
answer then compares with `target` field by field and option by option. Notes are left out.

`context` lists, by `source_id`:

| Field         | Description |
|---------------|-------------|
| `block`       | `before` and `after`: the other elements of the pair's block. The targets of `block.before` are the fielded translations a translator working through the block would already have, for a translation-memory condition. |
| `preceding`   | Up to 5 elements directly before the pair, regardless of block. |
| `source_page`, `target_page` | `before` and `after`: the other elements on the same page in the source and target fielding. Empty when the element has no `page` there. |

Context is the material, not a choice: which of it a model sees is up to the benchmark
run. Look up each id among the group's pairs and take its `source` or `target`, depending on
the direction translated. Only elements before the pair in `block` and `preceding` can be
given as fielded translations; everything after would include text the model is meant to
produce.

## Blocks

A block is an unbroken run of elements about one subject that belong together: an intro,
the battery it introduces, and the questions around it on the same theme (ESS10 B6–B12a,
trust in institutions). Every element is in exactly one block, and blocks don't nest.

Blocks are defined on the source fielding (`blocks` in `surveys.json`), so a translation
inherits its element's block. `block_id` follows `<program>_<round>_<slug>`, e.g.
`ess10_trust_institutions`, and is unique across the corpus. `title` is written by the
corpus, in English, for the dashboard and for prompts; it is not survey text and is never
translated or compared.

`topic` stays as a free-text tag: it can recur across the questionnaire, while a block is
one stretch of it.

## Pages

A page is what one respondent sees at once: a printed page in a paper questionnaire, or a
screen where a web or CAPI script defines one. It is recorded per fielding, on the source
and on each translation, because a translation can paginate differently. Fill it in only
where the document shows it; don't infer screens the document doesn't define.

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
`pairs.json` does this (capitalising a fill that starts a sentence); anything reading
`items.json` directly has to do it itself.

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

- **Intros are kept as elements of their own.** Transitional lines read or shown at the
  start of a section or question block (`Now we want to ask a few questions about
  politics and government.`) are `kind: "intro"` elements, in the block they introduce.
  A battery's stem is not an intro and is kept in `stem`.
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

- `item_id`, `survey_id`, `instructions` and `notes` are required on every source
  element and every translation object; `question_text` and `response_options` on every
  question and its translations, `text` on every intro and its translations; `kind` and
  `block` on every source element, and `question_number` and `answer_type` on every source
  question (`question_number` is generated in a fielding with `numbering: generated`).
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
- `python3 scripts/corpus.py` validates every program folder (required fields per kind,
  unique IDs, option counts, placeholder fills, `adapted` notes, modes, and that blocks
  are declared, unbroken and in order) and checks the JSON formatting and
  that `pairs.json` is up to date; `--format` rewrites the formatting and regenerates
  `pairs.json`.
