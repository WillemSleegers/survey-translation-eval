# survey-translation-eval

Real survey questions with their fielded translations, scripts that translate
them with a language model, and a dashboard that shows a run's translations next
to the reference, and a script that scores them against it.

The corpus has English sources with their Dutch translations (`ess`, `eb`,
`issp`) and Dutch sources with their English translations (`gm`, and `own`,
which we wrote ourselves).

| Topic | Where |
| --- | --- |
| What to do next | `TODO.md` |
| Open design choices, and what the runs so far found | `RESEARCH_QUESTIONS.md` |
| The corpus files and their conventions | `corpus/README.md`, `corpus/schema.yaml` |
| Where each questionnaire came from, and its license | `sources/programs.md` |
| Each run setting, context kind and placeholder | The dashboard's Docs page (`dashboard/src/Docs.tsx`) |

## Translation runs

Set a run up in `scripts/run_translation.R` and run it from the repo root; it is
saved to `runs/<run_id>.json`. `scripts/test_string.R` translates a few items
with the same prompts.

- Plain text, so any chat model can be used: part by part, or the whole item
  with each part between its own tags.
- Context first, each kind between its own tags, then the text to translate
  between `<translate>` tags. Keep the text to translate out of the context:
  inside it, the model translated the response options into the question.
- Instructions live in the system prompt, the templates and the context
  headings, which a run saves; code only fills the placeholders.
- The survey isn't named in the prompt, so the model translates instead of
  recalling a published version.

Before a run:

- Turn thinking off with `api_args = list(reasoning_effort = "none")`. LM
  Studio's toggle can't be relied on, and ellmer drops `params(reasoning_effort
  = ...)` for LM Studio.
- Try a prompt change on the problem items with `test_string.R` first, without
  tuning to them or to one model.
- Change one thing per run.

The dashboard rebuilds a run's prompts from its settings and the corpus
(`dashboard/src/prompts.ts`, `pairs.ts`); after changing how `translate.R`
builds them, run `Rscript scripts/check_prompts.R`.

`scripts/score.R` scores runs against the references, field by field and option
by option: exact match, a normalized match, and the similarity scores of the
[ditto](https://github.com/WillemSleegers/ditto) package (chrF, TER and BLEU,
and with a local llama.cpp server, BERTScore). `save_scores()` saves them to
`scores/<run_id>.json`, which the dashboard shows on its Runs page. Report the
two directions separately.

`scripts/claude_code_run.R` has Claude Code subagents translate instead of an
API. Such a run isn't comparable with an API run, since each subagent works
inside Claude Code's own prompt: for Claude as a ceiling, use
`chat_anthropic()`.

## License

The code is MIT (`LICENSE`). Each survey's `license` in its `survey.json` gives
the terms of its texts; `own` is CC BY 4.0. The corpus adjusts the
questionnaires where needed to make pairs comparable, so for the exact published
text go to the documents in `sources/programs.md`.
