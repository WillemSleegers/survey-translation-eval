# Research questions

How a model should be asked to translate, settled before a score means anything;
each question can be answered with runs that change one thing. The findings come
from runs since removed (in git history up to `e7428d7`), all at temperature 0
with thinking off. Own items are named by the middle of their ID: `education` is
`own2026_education_nl`.

## Settled

- **Thinking off.** Reasoning makes a run several times slower and wasn't shown
  to help; a run that mixed both was unusable. Every run sets `reasoning_effort
  = "none"`.
- **Plain text, not a JSON schema.** With a schema, EB QA3 and QC6 were left in
  Dutch in every run; in plain text they were translated, and numbered options
  always came back complete.

## Unit of translation

Part by part, the whole item, or a whole battery at once?

- The unit matters less than the model. EB nl-en, part by part against whole
  item:

  | Model | Left in Dutch | Lowercase | Options matching (of 146) | Batteries with varying stem (of 8) | Batteries with varying scale (of 8) |
  | --- | --- | --- | --- | --- | --- |
  | gemma-4-e4b | 0 / 2 | 5 / 0 | 70 / 69 | 4 / 2 | 0 / 3 |
  | gemma-4-12b | 0 / 0 | 0 / 0 | 77 / 78 | 4 / 2 | 0 / 0 |
  | qwen3.5-9b | 2 / 0 | 0 / 1 | 76 / 70 | 2 / 2 | 1 / 0 |

- Part by part, small models start a battery item in lowercase, continuing the
  stem's "…"; an instruction after `</translate>` mostly fixes it. Scoring can
  ignore the first letter's case.
- A battery's stem drifts in small words (QA2 "next"/"coming", D71 "If"/"When"),
  less with whole items; scales hold.
- **Next:** for consistency within a battery, compare `reuse = TRUE`, `memory`,
  and a battery as one unit (not built).

## Context

Which context helps?

- Block context (one EB run) made the QC1 scale consistent, but stems varied
  more: the model saw the Dutch of the other items, not its own English, which
  `memory` now gives.
- **Next:** no context against `block` against `memory`, and `preceding`. `page`
  waits for pages in the corpus.

## Recall of published translations

Does a model recall a published translation when it knows the survey? Most
likely for nl-en, where the reference is the widely published English source.
The prompt doesn't name the survey, as a precaution.

- **Next:** the same run with and without the survey's name; more exact matches
  with it points to recall.

## Models

- On the Mac (16 GB, about 12–14B at 4-bit), gemma-4-12b beats gemma-4-e4b and
  qwen3.5-9b on every count.
- On the PC (16 GB GPU), gemma-4-26b translates meaning better than gemma-4-12b
  but copies the "Dutch (English)" form of glossary entries onto terms without
  it; neither is ahead. A dense 27B fits only at Q3.
- Smaller models leave parts in Dutch (e4b EB QB7, qwen3.5-9b "Nederland");
  `checks = TRUE` is meant to catch that.
- EuroLLM 9B, translation-tuned, can't follow this prompt: it loses the tags and
  echoes the context.
- Claude Code subagents translated the hard own items cleanly, but such a run
  isn't comparable with an API run.
- **Next:** dedicated translation models (TranslateGemma, Hunyuan-MT), each with
  its own prompt format and only what it takes; a glossary it can't take could
  go into the source. Claude through the API, as a ceiling. Items not tuned on
  (`gm`).

## Translating for fielding

Can the prompt give a translation good enough to field: faithful rather than
literal, with terms specific to the country in the form respondents know them
("housing benefit (huurtoeslag)")?

- Asking for meaning over form fixed most literal errors ("familie" as "family")
  with the larger models.
- Rules in the system prompt for specific errors had no effect and moved other
  items; asking for natural or established wording pulled towards stock phrases.
- What works is a glossary entry that is the exact unit to copy, a phrase as the
  questionnaire has it ("WIA- of WAO-uitkering" → "disability benefit (WIA or
  WAO)"), with each item given only its own entries. How an item's wording
  should be read isn't a term; it goes in `translator_guidance`.
- Models copy an entry's case, so entries keep the questionnaire's capitals, and
  scale labels aren't entries.
- Where the Dutch was unclear, we changed the Dutch.
- **Next:** rerun gemma-4-12b and gemma-4-26b on own nl-en, whole items, and
  check that:
  - the scales and options of `marital_status`, `education` and `benefits` are
    capitalised;
  - "Unemployment benefit (WW)" is lowercased mid-sentence
    (`unemployment_benefit_duration`, `unemployed_take_any_job`);
  - `education_diploma` reads "this level";
  - no Dutch is added in parentheses to entries without it (`marital_status`,
    `tenure`, `supplementary_insurance`, `trust_parliament`); if it is, that's
    the prompt;
  - "gevolgd" is "attended", not "completed", without a glossary entry
    (`education`, `education_father`, `education_mother`); if not, explain it in
    `translator_guidance`.

  Glossary terms match the reference by construction, so they show the glossary
  is followed, not that the model translates well.

## Measuring

Nothing compares translations with references yet. Exact match per field and
option catches scale changes but counts synonyms as errors; a similarity metric
(chrF, COMET, embeddings) tolerates wording but may miss a change in meaning;
judgement by people or a model is closest to the purpose but slow or itself
uncertain. Report the two directions separately: the English is the original.
