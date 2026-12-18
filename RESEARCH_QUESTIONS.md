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

How to compare a translation with its reference? Exact match per field and
option catches scale changes but counts synonyms as errors; a similarity metric
(chrF, COMET, embeddings) tolerates wording but may miss a change in meaning;
judgement by people or a model is closest to the purpose but slow or itself
uncertain. Report the two directions separately: the English is the original.

`scripts/score.R` scores each field (intro text, stem, question, instructions)
and each option, by position, with exact match, a match ignoring whitespace,
the first letter's case and typographic quotes, dashes and ellipses, and the
similarity scores of the ditto package's `compare_strings()` (chrF, TER, BLEU,
ROUGE, METEOR, edit distance), 0 to 1. A field or option only one side has is
counted as missing or added. METEOR gives an identical one-word text 0.5 (its
fragmentation penalty), so it says little about options. With `bert = TRUE` it
adds embedding scores from a llama.cpp server (bge-m3): BERTScore F1, rescaled
by the score of 400 random pairs of corpus questions in the target language,
and the cosine of the mean-pooled embeddings.

- The two qwen4-35b-a3b runs on the test survey (whole items, 67 fields each,
  none missing or added):

  | Direction | Exact (of 67) | Options (of 45) | Questions (of 11) | Stems (of 4) | Mean chrF | Mean TER | Mean BERTScore |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | nl-en | 49 | 43 | 4 | 0 | 0.90 | 0.13 | 0.97 |
  | en-nl | 43 | 40 | 2 | 0 | 0.87 | 0.22 | 0.94 |

- The normalized match found nothing exact match missed.
- Exact match works for options, where the reference wording is what counts;
  for questions and stems it fails on almost every acceptable rewording ("How
  often in the past week have you …" against "In the past week, how often did
  you …").
- chrF on short fields doesn't separate errors from synonyms: "uren" for "uur"
  (a unit label after a number) scores 0.36, "Prefer not to say" for "I'd rather
  not say" 0.28, "neerslachtig" for "somber" 0.27.
- BERTScore tolerates rewording that chrF punishes, more in English than in
  Dutch: "Prefer not to say" 0.80 (chrF 0.28), "… felt down?" for "… feel
  down?" 0.95 (0.44), the nl-en stems 0.96 (0.59); but "neerslachtig" for
  "somber" 0.57, the en-nl stems 0.84. The rescaling uses a baseline per
  language, so BERTScore doesn't compare across directions.
- On short options embeddings are no better: the three lowest of either score
  are "No days" for "None" (0.17), "Geen" for "Geen enkele dag" (0.24), both
  fine, and "uren" for "uur" (0.36), an error. The cosine of mean-pooled
  embeddings sits at 0.95–1 for nearly everything.
- The errors found by reading the differences, none flagged by a score: en-nl
  `sleep` started in lowercase (BERTScore 0.93) and gave "uren"; "Volledig
  tevreden" for "Helemaal tevreden" is a fair but different scale label. These
  runs have no change of meaning, so whether a score catches one is untested.
- **Next:** test whether the scores catch a change of meaning, with
  translations altered on purpose (a negation, a scale label swapped, a
  qualifier dropped) next to rewordings that keep it; a judgement per field by
  a model (equivalent / different meaning / error), checked against our reading
  of these two runs; then the same on a larger set (own, EB).
