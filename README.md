# survey-translation-eval

A corpus of real survey questions in multiple languages, sourced from public multilingual
survey programs (and eventually contributed items), scripts that translate it with a
language model, and a dashboard for inspecting both.

No scoring logic lives here: a translation run saves the model's translations next to the
reference, and comparing them is left to whoever reads the output. For benchmarking, the
dashboard gives each version's pairs as a download: every source element and its
translation as one record, ready to use, with the surrounding elements a translator could
use as context. Other projects, including [survey-question-eval](https://github.com/)
(LLM issue-detection benchmark), pull items from it as needed. The intended use is to compare a
model's translation of a source item against the officially fielded one, so this repo's job
is to make that pair available and comparable.

## Structure

```
corpus/
  README.md        What the files are for, and the conventions for adding to them
  schema.yaml      The fields of each file's records; corpus.py checks the files against it
  ess/             European Social Survey
    survey.json    The survey: title, license, source language, and its blocks, each
                   with one record per question or intro, translation(s) nested inside
    briefs.json    Per language: what a translation into it is given (language tag,
                   respondent_country, glossary, placeholder fills)
  eb/              Eurobarometer (same files)
  issp/            International Social Survey Programme (same files)
sources/
  programs.md      Survey programs used, what's available, and their licensing terms
dashboard/         Vite + React app for browsing the corpus and the runs
scripts/
  corpus.py        Validate and format the corpus JSON
                   (python3 scripts/corpus.py [--format]; needs PyYAML)
  translate.R      Functions for a translation run: translate pairs with any ellmer model
  check_prompts.R  Check that the dashboard rebuilds a run's prompts as translate.R sends
                   them (Rscript scripts/check_prompts.R; sends nothing to a model)
  run_translation.R  Settings for a run; source it from the repo root
  test_string.R    Translate a few items with the same prompts, to try a model or prompt
                   on the items that go wrong
runs/
  <run_id>.json    One translation run: its run_id, model, settings and prompts, and
                   its translations (one record per pair)
```

## Dashboard

A browse-and-compare view, grouped by the version translated into and by block: source and translation
side by side, response options aligned by position so a shifted or missing option is visible
at a glance. Filter by topic and language and search across question text and IDs; matches
are highlighted. `[country]` placeholders are filled in from the direction's brief and marked.

```sh
cd dashboard
pnpm install
pnpm dev
```

It discovers program folders and runs automatically, so a new `corpus/<program>/` or
`runs/<run_id>.json` shows up without touching the dashboard code. A run is one of the versions
a column can show, for the versions it translated; the button next to it shows the run's
model, settings and prompts. On each card, a button per run column shows the exact prompts
that run sent for the item and the model's replies. Runs don't save the prompts: the
dashboard rebuilds them from the run's settings and the corpus the way `scripts/translate.R` does
(`dashboard/src/prompts.ts`), so an item edited since the run shows its new text. The two
build the pairs and the prompts each in their own language; `scripts/check_prompts.R`
does dry runs of every unit, direction and context kind and fails where the dashboard's
prompt differs from the one sent, so run it after changing either side. The replies are
saved, in runs since 2026-10-10.

The download button above the block saves the version's pairs (`<version_id>_pairs.json`):
its languages and brief, and one pair per element, `source` and `target` in the same shape
with the placeholders filled and the faithful version as the target, and `context`, the
pairs a translator could use as context (see `group` and `pair` in `corpus/schema.yaml`).

## Translation runs

Set the model, direction (`en-nl`, or `nl-en` to translate the Dutch back into English),
programs, unit and context in `scripts/run_translation.R` and run it from the repo root.
The run is saved to `runs/<time>_<direction>[_<context>][_reuse][_item]_<model>.json`, so a
run never overwrites another; `<context>` names how the context differs from the default (e.g.
`block`, `no-item`).

How an item is translated:

- **Part by part, in plain text.** A question's stem, question, instructions and
  response options are each their own request, as are an intro's text and instructions;
  the model returns plain text, not structured output, so any chat model can be used.
  Each request has the context first, each kind under its heading between its own tags
  (`<guidance>`, `<memory>`, …), then the text to translate between `<translate>` tags,
  and the instruction last. Response options are numbered, and the reply is read back by
  number.
- **Or the whole item at once.** With `unit = "item"`, the stem, question, instructions
  and response options go in one request, each between its own tags (`<stem>`,
  `<question>`, `<instructions>`, `<options>`), and the reply is read back by those tags. It has its own system prompt
  and template (`default_item_system_prompt`, `default_item_prompt`); the context kinds
  `item` and `translated` don't apply, and neither does `reuse`. A part missing from the
  reply is noted.
- **Context is a setting.** `context` is the set of kinds to give: `preceding` (up to
  five elements before the item), `block` (the rest of its block), `page`, `memory` (the
  block's earlier items with the run's translations of them, so a battery is worded the
  same throughout), `guidance` (the item's notes on meaning, only when translating the
  source), `item` (the item's other parts, untranslated) and `translated` (its parts
  translated so far). The default is `guidance`, `memory`, `item` and `translated`.
  `test_string.R` takes item IDs from the corpus, so a context can be tried on a few
  items first.
- **The system prompt says how to translate**, for meaning rather than word for word,
  and ends with what the version's brief in `briefs.json` gives (respondent_country,
  register, reading level, glossary), each in its sentence from `fielding_sentences`. The
  glossary gives the fixed translation of terms specific to the country, such as benefits and levels of education, often with the original in
  parentheses ("housing benefit (huurtoeslag)") because respondents know them by that
  name. For a questionnaire we write ourselves, an entry can also be a phrase as the
  questionnaire has it, for terms combined ("WIA- of WAO-uitkering"); how one item's
  wording should be read goes in its `translator_guidance`, not the glossary. Each item gets only the entries whose term occurs in
  it, a term found only within a longer one left out, and the system prompt it got is
  saved with its translation.
- **Reuse, optionally.** With `reuse = TRUE`, a stem, question or list of response options
  whose text was translated before in the run gets that translation again. A battery's
  stem and scale are then translated once, with its first item, and its later items are
  translated with them as context, so they're worded the same throughout.
- **Checks, optionally.** With `checks = TRUE`, every translation is checked: a glossary
  term in the source without its translation, common words of the source language
  left in it, response options missing or added, a part missing or lines added. One
  with problems is asked once, in the same conversation, for a corrected translation
  (`retry_prompt`, with a message per problem from `check_messages`); the reply with
  fewer problems is kept, and what is left goes in `notes`. Meant for use without
  review, where a flagged item can be held back. They catch mechanical errors, not
  wrong meanings.
- **The survey isn't named in the prompt.** The questionnaires and their translations are
  public, so a model told which survey an item is from may recall a published version
  instead of translating. The prompt gives only what the version's brief says.
- **Adapted items** are translated (or compared) in their faithful version; see
  `corpus/README.md` (Adaptations).

Before a run:

- **Turn thinking off** with `api_args = list(reasoning_effort = "none")` on the chat.
  LM Studio's reasoning setting defaults to on for models like Gemma 4, its toggle in the
  app can't be relied on, and ellmer's `params(reasoning_effort = ...)` is silently
  dropped for LM Studio. Thinking slows a run down and changes the translations, and a
  setting changed during a run mixes both in one run. LM Studio's server log shows
  `reasoning_tokens` per request, to check.
- **Try a prompt change on the problem items first** with `scripts/test_string.R`, which
  uses the same prompts, before a full run.
- **Change one thing per run**, so two runs can be compared in the dashboard.

A run's file records what's needed to reproduce it: the model, `params` and `api_args`,
direction, programs, context, reuse, the system prompt and the prompt templates (both as
written and as each version got them), the sentence each fact of a brief gets
(`fielding_sentences`), and the heading each kind of context gets in the prompt
(`context_headings`). Each of its `translations` has a `notes` field for
problems found while reading the reply: a different number of response options than the
input, a part returned untranslated, or parts reused from an earlier item, and with
checks the parts retried and the problems left; `retries` holds the retry prompts and
replies.

**Claude Code instead of an API.** `scripts/claude_code_run.R` writes a run's prompts to
`claude_code/prompts.jsonl` (gitignored) without sending them. Claude Code gives each one
to a fresh subagent and writes the replies to `claude_code/replies.jsonl`, and the script
reads those back into a normal run, with provider `Claude Code`. The prompts and the reading
of the replies are `translate.R`'s; there's no temperature or other sampling setting, and
it works for `unit = "item"` without `memory` only, since the prompts are written before
any reply. Own's English reference was drafted by Claude, so a Claude
run is graded against its own kind of English there.

Such a run isn't comparable with a run through an API, so don't draw conclusions about
models from it. A subagent gets the run's system prompt as text in the user message,
inside Claude Code's own system prompt and tool definitions (about 30,000 tokens per
subagent), and its reply is one draw with Claude Code's sampling. For Claude as a
ceiling, run `run_translation.R` with `chat_anthropic()` instead, which also costs
far fewer tokens.

## Scope

- Real questions and intros from real survey programs, not synthetic items. Elements
  are grouped into blocks (and pages, where the document shows them) so a model can be
  given the context a human translator would have.
- Each survey program has its own folder under `corpus/`. A source-language question and
  its translation(s) are kept as separate records (each with its own `item_id`), nested
  under the source item rather than merged — a translation is not assumed to preserve
  every property of the original (wording, difficulty, connotation can shift).
- Every survey records under what terms its text may be reused (`license`), and
  `sources/programs.md` where each questionnaire came from, with its documents.
- **Items are sourced from real questionnaires but are not necessarily verbatim.** Where
  the original documents make a source and its translation non-comparable — for example
  when the source carries translator-facing glosses that no national instrument contains —
  the text is adjusted so the pair can be compared. Adjustments serve translation
  comparison, not fidelity to the original PDF. Treat this corpus as a derived work, and
  go to the documents in `sources/programs.md` if you need the questionnaire exactly as
  published.

## License

The code is under the MIT License (`LICENSE`). The corpus texts are not: each survey's
`license` in its program's `survey.json` gives the terms of its questionnaire and
translations, and `sources/programs.md` what each program allows. The own survey (`own`),
written for this corpus, is CC BY 4.0.

## Status

See `sources/programs.md` for candidate sources and `corpus/README.md` for the
files and their conventions.
