# CLAUDE.md

Where the work stands: "Next" at the top of TODO.md, and RESEARCH_QUESTIONS.md for the
open design choices and the results of the runs so far.

Before adding to or changing the corpus, read `corpus/README.md` (what the files are for,
and the conventions) and `corpus/schema.yaml` (the fields); run `python3 scripts/corpus.py
--format` afterwards.

Before changing the translation scripts (`scripts/translate.R`, `run_translation.R`,
`test_string.R`) or starting a run, read "Translation runs" in README.md. In short:

- Thinking off for every run: `api_args = list(reasoning_effort = "none")`. Don't trust
  LM Studio's toggle, and `params(reasoning_effort = ...)` is dropped for LM Studio.
- Don't name the survey in a prompt; the model may recall the published version.
- Items are translated part by part in plain text, context between `<context>` tags and
  the text to translate last between `<translate>` tags. Keep it that way: putting the
  part to translate inside the context (and then asking for only that part) made the
  model translate the response options into the question.
- Instructions to the model belong in the system prompt, the prompt templates and the
  context headings, which a run saves and the dashboard's Prompt popover shows; code
  only fills the placeholders with the item and its context. Don't add instructions or
  headings in code.
- `str_glue()` evaluates its arguments in order: compute values from `item`, `part`,
  `to` etc. before the call, or a later argument sees the already-replaced name.
- The dashboard's Docs page (`dashboard/src/Docs.tsx`) explains the run settings, context
  kinds and placeholders; update it when you add or change one.
- The dashboard rebuilds a run's prompts and the pairs in TypeScript
  (`dashboard/src/prompts.ts`, `pairs.ts`): after changing how `translate.R` builds
  either, make the same change there and run `Rscript scripts/check_prompts.R` (dry
  runs, no model).
- Ask before running anything that sends requests to a local model; try prompt changes
  on the problem items with `test_string.R` before a full run.
