# Corpus

Survey questionnaires and their translations, one folder per program (`ess/`,
`eb/`, `issp/`, `gm/`, `own/`, `test/`). `schema.yaml` lists the fields of each
file. `python3 scripts/corpus.py` checks every folder against it; `--format`
rewrites the files in their canonical formatting and numbers the own survey's
questions. It needs PyYAML.

## Files

- `survey.json`: the survey: its title, license and source language, and its
  blocks in questionnaire order, each with its items: one record per
  source-language element (a question or an intro), with its translations nested
  inside, each with its language. A survey's translations into one language are
  a version, whose ID is the survey's and the language's (`ess10_nl`). Where a
  questionnaire came from, with its documents, is in `sources/programs.md`.
- `briefs.json`: one record per language translated into, with what a
  translation into it is given: the language as a tag (`en-GB`), who it is for
  (respondent_country, register, reading level), the glossary, and the fills for
  placeholders. A program without briefs has no `briefs.json`. The survey's
  source_language is a tag too; the prompts name the language from it, e.g.
  British English.

For benchmarking, the dashboard builds each version's pairs from these files and
offers them as a download: one pair per source element and translation, in
questionnaire order. Give a model `source` and ask for that shape, and its
answer compares with `target` field by field and option by option. `context`
names the pairs a translator could use as context; which of it a model sees is
up to the run, and only those before the pair can be given as translations,
since the rest includes text the model is meant to produce.
`scripts/translate.R` builds the same pairs for a run.

## Own survey

The own survey (`own/`) is the one program we write ourselves; `OWN` in
`scripts/corpus.py` lists it. Its English was never fielded but written for the
corpus, so the dashboard calls it the reference, and it has no source document.
We add and move its elements, so its IDs are names rather than numbers
(`own2026_voluntary_excess_nl`, `own2026_intro_housing_nl`): a new element gets
a new ID, and no other element's ID changes. `corpus.py --format` numbers its
questions in order; consecutive questions with the same stem are one battery,
with one number and a letter per item (`58a`). A new question can leave out its
`question_number`.

## Test survey

The test survey (`test/`) is a short survey of our own on wellbeing and daily
life, in English with a Dutch translation, for trying a model or a prompt change
in a few minutes, in either direction, before a full run. Like the own survey it
was written for the corpus, so `OWN` in `scripts/corpus.py` lists it too. Its 14
elements cover each kind: intros, a 0–10 scale, a battery whose items continue
the stem in lowercase, an idiom with translator guidance, a numeric question
with two units, an open question, and the brief's glossary term (`GP`) and
placeholder (`[country]`). Keep it small: add an element only for a kind it
doesn't cover yet.

## Glossary

A glossary entry gives the translation of a term specific to the country,
keeping the original in parentheses where respondents know the term by that
name, from letters and websites ("housing benefit (huurtoeslag)"). A term can be
a phrase as the questionnaire has it, for terms combined ("WIA- of
WAO-uitkering"). How one item's wording should be read ("gevolgd" meaning
attended, not completed) is not a term: it goes in the item's
`translator_guidance`.

Write a term and its translation with the capitals they have in the
questionnaire: terms are matched regardless of case, but models copy a
translation's case, so a lowercase entry for a response option gives a lowercase
option. The translation prompt lists only the entries whose term occurs in the
item, leaving out a term found only within a longer one.

The reference contains each entry's translation where its term occurs, adapted
to the sentence. A changed entry means updating the reference wherever its term
occurs.

## Blocks and pages

A block is an unbroken run of elements about one subject that belong together:
an intro, the battery it introduces, and the questions around it on the same
theme (ESS10 B6–B12a, trust in institutions). The survey lists its blocks in
questionnaire order, each with its elements, so every element is in exactly one
block; blocks don't nest, and a translation takes its element's block. Unlike a
block, a `topic` can recur across the questionnaire.

A page is what one respondent sees at once: a printed page in a paper
questionnaire, or a screen where a web or CAPI script defines one. It is
recorded on the source and on each translation, because a translation can
paginate differently. Fill it in only where the document shows it; don't infer
screens the document doesn't define.

## Placeholders

Source questions contain placeholders that each version fills in: the source has
`...the political system in [country] allows people like you...`, the Dutch
`...het politieke systeem in Nederland mensen zoals u...`.

The placeholder stays in the source on purpose: one source element is shared by
every translation of it, so resolving it there would be wrong the moment a
second country is added. The fills are in the version's brief, written in the
source language: for Dutch, `[country]` is `the Netherlands`, not `Nederland`.
Filled in, the source reads as the English a faithful translation into that
version would start from. A source has to be filled in before it is compared
with a translation; the pairs do this, capitalising a fill that starts a
sentence.

| Placeholder | Fill for Dutch | Use |
| --- | --- | --- |
| `[country]` | the Netherlands | The country as a noun. |
| `[nationality]` | Dutch | As an adjective: `the [nationality] government`. |
| `[month/year]` | March 2021 | ESS10 B13: the date of the last national election. |
| `[national parliament]` | parliament | ISSP 2014 Q41–42 (printed `[appropriate national legislature]`). |

The corpus may reword around a placeholder so it reads grammatically once
filled. A program's own placeholder is normalised to these names (ISSP
`(COUNTRY)` becomes `[country]`), and a possessive like `[country]'s parliament`
becomes `the [nationality] parliament`. The reworded element's notes give the
wording as printed.

## Adaptations

Fielded translations are adapted for measurement equivalence (ESS follows
TRAPD), so reordered clauses, a card reference moved to its own sentence or an
added clarification are often deliberate. Don't expect a literal match, and
don't "fix" them into literal parallels. A spotted adaptation gets `adapted:
true`, notes starting with `Deliberate adaptation:` that say what changed, and,
where useful, a `faithful` version: a minimal edit that only undoes the
adaptation, written and reviewed by the corpus, so a faithful translation of the
source can be scored against it. The pairs use the faithful version as the
target. A benchmark scoring against the fielded text excludes or separately
reports adapted pairs.

## Transcription

Text is transcribed verbatim from the questionnaire PDF, including its
typography (curly quotes, `…`), with the exceptions below; where verbatim text
would make a pair non-comparable it is adjusted, and the element's notes say so.
Text we write ourselves (the own survey) uses straight quotes.

- Intros are elements of their own: transitional lines at the start of a section
  or question block are `kind: intro`, in the block they introduce. A battery's
  shared introduction is not an intro but its items' `stem`.
- Routing is left out: filter and skip text (`ASK ALL`, `VRAAG IEDEREEN`, `GO TO
  A4`) is CAPI logic, not something said or shown to anyone.
- Footnote markers are removed: a superscript number (`careful2`) points to a
  translator footnote, whose text goes to `translator_guidance`, verbatim, one
  footnote per line.
- Answer codes are left out, except on 0–10 scales: those list every point, and
  the two endpoints carry their label after a spaced en dash, `0 – You can't be
  too careful`, `1`, … `10 – Most people can be trusted`. The dash is a corpus
  convention.
- Non-substantive options are kept only when the respondent sees them:
  `(Refusal)` and `(Don't know)` in an interviewer-administered instrument
  (ESS), or codes a web script hides (Eurobarometer `HIDESPECIAL`), are left
  out; a printed `Can't choose` box in a self-completion questionnaire (ISSP) is
  kept.
- Placeholders may be restored or reworded: when the only English available is
  one country's version, the country name becomes a placeholder, and the notes
  say so.
- Read-out options keep their punctuation: where the interviewer reads the
  options as the end of the question (`are you… READ OUT…`, `very interested,` …
  `or, not at all interested?`), the commas and question mark are part of what
  is said.
- Instructions are one per line, in printed order.
- Grid layout is flattened: a column header stacked over several lines is joined
  with spaces (`Nu Lid Actieve deelname`), and a bulleted list inside a question
  is run into the sentence.
- Battery instructions are per item: the first item carries the stem's
  instructions (`CARD 9`, `READ OUT…`), later items the reminder printed for
  them (`STILL CARD 9 (IF NECESSARY: …) READ OUT…`), without the CAPI `[Display
  before …]` wrapper.
