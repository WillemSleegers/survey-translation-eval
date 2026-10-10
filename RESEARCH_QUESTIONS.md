# Research questions

The project compares a language model's translation of a survey item with the translation
that was actually fielded. Before a score means anything, the way a model is asked to
translate has to be settled. These questions are about that setup; each can be answered
with runs that change one thing.

So far there are five runs, all Eurobarometer 100.2 (38 items), Dutch into English, with
gemma-4-e4b at temperature 0:

| Run | Unit | Output format | Context | What stood out |
| --- | --- | --- | --- | --- |
| 2026-10-10 10:53 | Part by part | Plain text, tagged prompt | None | All items in English; battery items often lowercase; stems vary within a battery |
| 2026-10-10 10:38 | Part by part | Plain text | None | Response options added to six questions and stems |
| 2026-10-09 23:11 | Whole item | JSON schema | Block | QC1 scale consistent; stems vary more; QA3 and QC6 still in Dutch |
| 2026-10-09 23:02 | Whole item | JSON schema | None | QA3 and QC6 questions left in Dutch |
| 2026-10-09 | Whole item | JSON schema | None | QA3 and QC6 left in Dutch; "on the whole" dropped in D70 |

## 1. Unit of translation

Should a model translate an item in one request (stem, question and response options
together), part by part (stem, then question, then options), or a whole battery at once?

- **Why it matters.** Translating the whole item lets the model keep the question and its
  scale coherent and takes one request instead of up to three. Part by part keeps each
  reply simple and suits dedicated translation models, which return only a translation.
  A battery in one request is the most direct way to keep a shared stem and scale worded
  the same across its items.
- **So far.** The switch to part by part fixed the untranslated questions, but it also
  changed the output format (JSON to plain text) at the same time, so the two effects
  can't be separated. Closeness to the source is about the same: 73 and 74 of 146
  response options match the English source exactly in the two part-by-part runs.
  Part by part brought its own problems: options leaking into the question (fixed with
  the tagged prompt) and battery items starting lowercase.
- **How to test.** A run setting for the unit (part, item, battery), with whole items in
  plain text in the same tagged prompt and a fixed reply shape (`Question: …`,
  `Response options:` numbered). Run Eurobarometer with each and compare completeness,
  consistency within batteries, and closeness to the reference.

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
- **How to test.** Compare no context, the block untranslated, and the block with the
  model's own translations of earlier items. Translation memory (the fielded translations
  of earlier items) is a separate condition: for Dutch into English it shows the
  reference, so it inflates scores.

## 3. Output format

Does the format a model has to answer in affect the translation?

- **Why it matters.** Structured output (a JSON schema) makes replies easy to parse but
  needs a model that supports it, and forcing a format can lower the quality of what a
  model writes. Plain text works with any model but has to be parsed.
- **So far.** With a JSON schema, two questions (QA3, QC6) were left in Dutch in all three
  runs while their options were translated. In plain text, part by part, both were
  translated. Numbered options came back complete in every plain-text run.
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
- **So far.** Only gemma-4-e4b (about 4B parameters). Also available locally:
  Qwen3-4B, Llama 3.2 (1B, 3B), SmolLM3-3B, and translategemma (4B, 12B), which uses its
  own prompt format.
- **How to test.** The current setup across the available models, translategemma with its
  own prompt. Both directions, more than one survey.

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
