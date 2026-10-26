# Research questions

The project compares a language model's translation of a survey item with the translation
that was actually fielded. Before a score means anything, the way a model is asked to
translate has to be settled. These questions are about that setup; each can be answered
with runs that change one thing.

The runs below were all Eurobarometer 100.2 (38 items), Dutch into English, at
temperature 0 with thinking off, with the prompts from before the changes in
question 7. They were removed on 2026-10-26, being stale after the changes to
the prompts and the corpus; they are in git history (`b963107`). "Context" is
what the run gave from the corpus; part by part, every request also has the
item's other parts and its parts translated so far. Earlier runs, with a JSON
schema or the first plain-text prompts, were removed; the findings below that
mention them are in git history (`0feb7d5`). The own runs (2026-10-10 `1727` and
`1839`, 2026-10-12 `1611`, `1614`, `1717` and `2317`) were removed on
2026-10-26, when 34 items were added, the items renumbered and given IDs from
variable names; they are in git history (`e7428d7`). Item numbers of the own
survey below are the old ones: Q10 is now Q12, Q16 Q21, Q17 Q22, Q19 Q26, Q21
Q30, Q28 Q49 and Q31 Q56; Q6 is unchanged.

| Run | Model | Unit | Output format | Context | What stood out |
| --- | --- | --- | --- | --- | --- |
| 2026-10-10 15:57 | qwen3.5-9b | Whole item | Plain text, tags per part | None | QA2_6 lowercase; 70 of 146 options match the source |
| 2026-10-10 15:52 | qwen3.5-9b | Part by part | Plain text, tagged prompt | None | "Nederland" and "Europa" (QC1) left in Dutch; QC1 scale varies; D71 stem restructured |
| 2026-10-10 15:47 | gemma-4-12b | Whole item | Plain text, tags per part | None | All in English, no lowercase, every scale consistent; 78 of 146 options match |
| 2026-10-10 15:42 | gemma-4-12b | Part by part | Plain text, tagged prompt | None | All in English, no lowercase, every scale consistent; 77 of 146 options match |
| 2026-10-10 14:03 | gemma-4-e4b | Whole item | Plain text, tags per part | None | No lowercase; QB7 stem and questions left in Dutch; QC1 scale varies |
| 2026-10-10 13:41 | gemma-4-e4b | Part by part | Plain text, tagged prompt | None | 5 battery items start lowercase (12 before the current prompts) |

The counts below compare with the English source by exact string, which is crude: a
synonym counts as a miss.

## 1. Unit of translation

Should a model translate an item in one request (stem, question and response options
together), part by part (stem, then question, then options), or a whole battery at once?

- **Why it matters.** Translating the whole item lets the model keep the question and its
  scale coherent and takes one request instead of up to three. Part by part keeps each
  reply simple and suits dedicated translation models, which return only a translation.
  A battery in one request is the most direct way to keep a shared stem and scale worded
  the same across its items.
- **So far.** The unit is now a run setting (`unit = "part"` or `"item"`); whole items go
  in plain text, each part between its own tags. Per model, part by part against whole
  item:

  | Model | Left in Dutch | Lowercase | Options matching (of 146) | Batteries with varying stem (of 8) | Batteries with varying scale (of 8) |
  | --- | --- | --- | --- | --- | --- |
  | gemma-4-e4b | 0 / 2 | 5 / 0 | 70 / 69 | 4 / 2 | 0 / 3 |
  | gemma-4-12b | 0 / 0 | 0 / 0 | 77 / 78 | 4 / 2 | 0 / 0 |
  | qwen3.5-9b | 2 / 0 | 0 / 1 | 76 / 70 | 2 / 2 | 1 / 0 |

  Part by part, a battery item is translated with the English stem ending in "…" right
  before it, and small models continue that sentence in lowercase; whole items avoid
  that by design. Whole items had fewer drifting stems with both Gemma models. The
  unit matters less than the model: gemma-4-12b has no failures in either unit, and the
  remaining stem drift is in small words ("next" against "coming 12 months", "If"
  against "When").
- **How to test.** Still open: a battery as one unit (stem, scale and every item's
  question in one request), against part by part with `reuse`, for consistency within
  batteries.

## 2. Context

Does giving the model the rest of the block improve its translations, and which context
helps most?

- **Why it matters.** A human translator sees the whole questionnaire. Context can make
  terms and scales consistent, but it also lengthens the prompt, which may distract a
  small model.
- **So far.** One run with block context (whole item, JSON): the QC1 scale became
  consistent, but battery stems varied more ("If" against "When", "do you" against
  "would you"). The model saw the Dutch of the other items but not its own English for
  them.
- **How to test.** Compare no context, the block untranslated, and the block's earlier
  items with the run's own translations (`memory`, which now means that; it used to show
  the fielded translations, a condition that was never run and is gone, since for Dutch
  into English it showed the reference).

## 3. Output format

Does the format a model has to answer in affect the translation?

- **Why it matters.** Structured output (a JSON schema) makes replies easy to parse but
  needs a model that supports it, and forcing a format can lower the quality of what a
  model writes. Plain text works with any model but has to be parsed.
- **So far.** With a JSON schema, two questions (QA3, QC6) were left in Dutch in all three
  runs while their options were translated. In plain text, part by part, both were
  translated. Whole items in plain text translated QA3 and QC6 too, but gemma-4-e4b left
  QB7 in Dutch, so the format isn't the whole story for that model. Numbered options came
  back complete in every plain-text run. With tags per part, gemma-4-e4b leaves out the
  closing `</options>` tag; the reply is read without it.
- **How to test.** Same unit and prompt, with the reply as JSON schema against plain text
  with a fixed shape. Count untranslated or incomplete replies, then compare closeness.

## 4. Recall of published translations

Does a model reproduce a published translation instead of translating when it knows which
survey an item comes from?

- **Why it matters.** The questionnaires and their official translations are public and
  probably in training data. A model that recalls them scores well for the wrong reason,
  most likely for Dutch into English, where the reference is the widely published English
  source.
- **So far.** The prompt doesn't name the survey, as a precaution. Not tested.
- **How to test.** The same run with and without the survey's name in the prompt. A
  higher share of exact matches with the name points to recall. Expect a larger effect
  for larger models.

## 5. Thinking

Does letting a model reason before it answers change its translations?

- **Why it matters.** Reasoning makes runs several times slower, and for translation it
  may not help, or may make a model rewrite more freely.
- **So far.** One run turned out to mix both: about 60 requests with reasoning (280 to
  640 tokens each) and the rest without. It was deleted; thinking is now off in every
  run with `reasoning_effort = "none"`.
- **How to test.** The same run with reasoning on and off, as two runs, never mixed.

## 6. Models

How do general chat models compare with dedicated translation models, and how much does
size matter?

- **Why it matters.** The answer decides which models are worth running at all, and
  whether the prompt has to suit models that ignore instructions and context.
- **So far.** Three general models, both units (see question 1). gemma-4-12b is the best
  on every count: everything translated, no lowercase items, every battery's scale
  consistent, and the most options matching the source. gemma-4-e4b and qwen3.5-9b each
  have a few small failures (Dutch left in, a lowercase item, a varying scale). Prompt
  changes aimed at e4b's failures helped only partly; the larger model fixed them
  without. The Mac (M1 Pro, 16 GB) fits about 12–14B at 4-bit, so gemma-4-26b and -31b
  are out. Also available locally: Qwen3-4B, Llama 3.2 (1B, 3B), SmolLM3-3B, and
  translategemma (4B, 12B), which uses its own prompt format.
- **So far, on a Windows PC with an RTX 5080 (16 GB), 2026-10-12.** Own nl-en, whole
  items, default context.
  - On the prompts of question 7, gemma-4-26b-a4b and qwen3.8-27b (`1611`, `1614`)
    fixed most of gemma-4-12b's meaning errors ("relatives", "Nowadays" kept, the
    agreement scale), but both still had "completed" for "gevolgd" (Q16).
  - With each item's own glossary entries (`1717`, `2317`), neither model is ahead.
    gemma-4-12b uses the glossary as given; gemma-4-26b translates meaning better but
    copies the "Dutch (English)" form onto terms without that form, Dutch first,
    and once broke a sentence with it ("a aanvullende zorgverzekering", Q28).
    gemma-4-12b turns the trust scale's "Heel veel / Veel" into "A lot / Some" (Q31).
  - EuroLLM 9B instruct, trained with a European-language focus, translates well where
    its reply is clean, but can't follow this prompt: whole items, 16 of 59 replies
    lose their tags and can't be read; part by part, it echoes the context, tags and
    notes into its translations (both runs deleted). So translation-tuned models struggle
    with this prompt (context, tags, glossary, memory); whether they translate worse
    is open. TranslateGemma and Hunyuan-MT (`hy-mt2-7b`) haven't been run. A fair test
    gives each its own prompt format and only what that format takes; a glossary it
    can't take could be put into the source before translation.
  - Not usable on 16 GB: a dense 27B fits only at Q3 (qwen3.8-27b), and muse-glimmer
    runs partly on the CPU and reasons whatever the reasoning settings.
  - Six Claude Code subagents translated own Q16, Q17, Q21, Q28 and Q31a cleanly, but
    that isn't a fair test (see README, "Claude Code instead of an API"); a run
    through the API is in TODO.md.
- **How to test.** The current setup across the available models, translategemma with its
  own prompt. Both directions, more than one survey.

## 7. Translating for fielding

Can the prompt produce a translation good enough to field, rather than one that only
compares well with a reference?

- **Why it matters.** The aim is a translation for a real survey: faithful, not literal,
  with terms specific to the country (benefits, levels of education) in the form
  respondents know them, often the translation with the original in parentheses
  ("housing benefit (huurtoeslag)"). The earlier prompts said "do not add, drop or
  explain anything" and "keep the source's capitalization and punctuation", which push
  towards a literal translation and forbid those glosses. The own runs `1727` and `1839`
  show literal errors: "familie" as "family", "gevolgd" as "completed", "opleiding" as
  "course".
- **What changed.** The system prompt now asks for meaning over form (restructured
  sentences, false friends), and ends with what the version translated into is given in
  its brief (country, register, reading level; own: B1) and the glossary entries whose
  term occurs in the item. The item's notes on meaning (`guidance`) and its surrounding
  items each get their own tags in the prompt, instead of one
  `<context>`, and the instruction comes after the item. `memory` gives the block's
  earlier items with the run's own translations. Mode was left out: the text shows it,
  and a translation that changed with the mode would be an adaptation.
- **So far (2026-10-12, own nl-en, whole items).**
  - With gemma-4-26b and qwen3.8-27b, most meaning errors went, but "gevolgd" stayed
    "completed" (Q16), "WIA- of WAO-uitkering" became "disability benefit (WIA) or
    disability benefit (WAO)", and gemma left zzp’er untranslated.
  - Rules added to the system prompt for these (parts of an item agreeing, using the
    glossary as written, merging shared glosses) had no effect, and moved items they
    weren't about (Q6, Q10). A rule changes how a model writes in general; at the word
    where it goes wrong, the source words and the fluent English written so far
    decide. Asking for "what a native speaker would naturally read in a questionnaire"
    and "established scale wording" pulled the other way, towards stock phrases such
    as "the highest level of education you have completed", so both were dropped.
  - What worked is a glossary entry that is the exact unit to copy: a phrase as the
    questionnaire has it ("WIA- of WAO-uitkering" → "disability benefit (WIA or WAO)",
    "hoogste opleidingsniveau dat u heeft gevolgd" → "attended"). Since we write the
    Dutch and the glossary, entries can be phrases: terms combined, and concepts whose
    obvious translation is wrong. Each item gets only its own entries, so nothing
    unrelated is there to copy. Q16, Q19 and Q21 then came out right in both models.
  - The models copy entries as written, including their case: scale labels as entries
    ("strongly agree") made gemma lowercase the whole scale, and a scale label isn't
    a glossary term anyway, so those entries were removed.
  - Where the Dutch itself was unclear, it was changed: Q17's "deze opleiding" only
    meant the level asked about in Q16, and was read as "course"; Q16 and Q17 now say
    "opleidingsniveau".
- **How to test.** On own nl-en with gemma-4-12b: the meaning-error items, the glossary
  items and a battery in `test_string.R`, then two whole-item runs against `1839` (new
  prompts with `guidance`, then with `memory` added). Glossary renderings taken from
  the reference match it by construction, so they show the model follows the glossary,
  not that it translates well. Only own's reference has glosses; ESS, EB and ISSP follow
  other conventions.

## Measuring

All of the above needs a way to compare a model translation with the reference. Nothing
does that yet; runs are read side by side in the dashboard. Open choices:

- **Exact match** per field and option is simple and catches scale changes ("Completely
  dissatisfied" against "Not at all satisfied") but counts every synonym as an error.
- **A similarity measure** (an MT metric such as chrF or COMET, or embeddings) is
  tolerant of wording but may miss a change in meaning that matters for measurement.
- **Judgement**, by people or a model, on whether the item still measures the same thing,
  is closest to the purpose but slow or itself uncertain.
- **Reporting.** The two directions separately: English is the original, not a
  translation of the Dutch.
