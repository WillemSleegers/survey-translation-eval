# TODO

## Next

The prompts are now aimed at translations for fielding (see `RESEARCH_QUESTIONS.md`,
question 7): translate for meaning, the fielding's country, register, reading level and
glossary in the system prompt, each kind of context in its own tags, and `memory` as the
run's own translations of the block's earlier items. Untested on a model. Next, with
gemma-4-12b on own nl-en:

1. **Review own's glossary** (`corpus/own/surveys.json`, `own2026_en`). Choices to check:
   zzp’er as "self-employed without employees" (the reference has "freelancer"),
   bijstand and WIA/WAO as single terms the model has to fit into compounds, no entry
   for "lagere school", hbo as "university of applied sciences".
2. **`test_string.R`** on the meaning errors, the glossary items and the Q32 battery in
   order (glosses used? compounds adapted? `memory` too long?).
3. **Two whole-item runs**, compared with `2026-10-10-1839`: the new prompts with
   `context = "guidance"`, then with the default (`guidance` and `memory`).
4. Part by part with the new prompts: check that battery items don't start lowercase
   now that the system prompt no longer asks to keep the first letter's case.

`test_string.R` with gemma-4-12b (2026-10-11): the glossary works (all but Q19's
zzp’er), but the meaning errors stay ("family members", "completed", "following a
course", "tegenwoordig" and "meestal" dropped) and the scale is "Totally agree" for
"Strongly agree". The aim is fully automatic translation with a local model, so next:
bigger local models (gemma-4-26b/-31b, on other hardware than the Mac), the Claude Code
run as a ceiling, and a go/no-go on a full run plus items not tuned on (`gm` nl-en).
`checks = TRUE` (off by default) catches the glossary misses and retries; untried on a
model.

## Corpus

- [ ] **Intros and pages: PDF pass per program.** The format supports them, but none are
      transcribed yet (see `sources/programs.md`). Go through each source and translation
      PDF and add the intros as `kind: "intro"` elements, plus `page` where the document
      shows layout:
  - [ ] ESS10 (EN source, NL)
  - [ ] EB 100.2 (EN basic questionnaire, NL)
  - [ ] ISSP 2014 Citizenship II (EN source, NL paper questionnaire, which has real pages)
- [ ] **Review the 44 blocks** assigned to the existing items by topic and shared stem.
      Adjust their boundaries and titles during the PDF pass, since intros mark where a
      block starts. Specific cases:
  - ESS10 B33–B36 is one block ("Income differences and gay and lesbian rights")
    because the four share a stem.
  - Many blocks have one item (e.g. ESS B26, EB QA3).
- [ ] **Pages in CAPI/CAWI**: ESS10 and the EB spec don't define screens. Decide whether
      to leave `page` empty there or to adopt a convention.
- [ ] More sources: EU-SILC and the World Values Survey are not yet checked.
- [ ] **LISS**: see if we can include the Core Study questionnaires. The Dutch and English
      codebooks are public and would give nl → en pairs, but they're "all rights
      reserved", so ask Centerdata for permission (see `sources/programs.md`).
- [ ] ISSP 2014: look for a corrected edition of the source questionnaire (the one used is
      the "version voted April 30, 2013").
- [ ] More languages and rounds. The Gezondheidsmonitor (`gm`) and our own survey (`own`)
      are NL → EN; the rest is EN → NL.
- [ ] **Review the English of `own`** (Claude's draft) before using it as a reference, and
      choose a license for it.
- [ ] `gm` and `own` aren't in the default `programs` of `scripts/translate.R`,
      `run_translation.R` and `test_string.R` yet.

## Translation runs (`scripts/translate.R`)

- [ ] **Consistency within a battery.** Each item is translated on its own, so a battery's
      shared stem and scale get worded differently from item to item. With gemma-4-12b
      only stems drift, in small words (QA2 "next"/"coming", D71 "If"/"When", QB2
      "about"/"on"); scales hold. Options, most direct first:
  - Part by part with `reuse = TRUE`: the stem and scale translated once, with the
    battery's first item, and reused. Exists, never run; compare with `2026-10-10-1542`.
  - A battery as one unit (`unit = "battery"`): stem, scale and every item's question in
    one request, one `<question>` tag per item, split back into items when read.
    Consistent by construction, and the tags should keep the capitals as in item mode.
  - The run's own translations of the block's earlier items as context (`memory`, now
    in the default context): a nudge, no guarantee. Not yet run.
- [ ] **Battery items start lowercase** ("your life in general?") part by part, read as a
      continuation of the English stem ending in "…" in the context (without the
      translated stem they start with a capital). "battery item" in `{part}` and "the
      first letter" in the system prompt took it from 12 items to 5 (`2026-10-10-1341`);
      an instruction after `</translate>` to 1 in tests. Whole items have none, and
      gemma-4-12b has none in either unit. Not worth more prompt tuning; ignore the first
      letter's case in scoring. The new prompts dropped "the first letter" and put the
      instruction after `</translate>`; recheck part by part.
- [ ] **Untranslated parts.** Smaller models leave parts in Dutch: gemma-4-e4b QB7_1 and
      QB7_2 as whole items (`2026-10-10-1403`; the stem garbled, "Geef aan" became
      "Indiqueer"), qwen3.5-9b "Nederland" and "Europa" part by part
      (`2026-10-10-1552`). gemma-4-12b none. Options, for models that need them:
  - Retry and better detection: `checks = TRUE` looks for common words of the input
    language in the output and asks once for a corrected translation. Untried on a
    model; falling back to part by part (which translated QB7) isn't in.
  - An instruction after `</translate>` ("Translate every part into English"); weak, as
    the earlier whole-item runs had "Answer in {to}." and still left items in Dutch.
- [ ] **Models.** Run: gemma-4-e4b, gemma-4-12b, qwen3.5-9b (EB nl-en, both units);
      gemma-4-12b is best. The Mac (M1 Pro, 16 GB) fits about 12–14B at 4-bit. Not yet
      run: translategemma-12b-it and -4b-it (own prompt format, see below),
      qwen3-4b-2507, llama-3.2-1b/3b, smollm3-3b.
- [ ] **A Claude Code run.** `scripts/claude_code_run.R` is ready but hasn't been run:
      write the prompts, have Claude Code give each to a fresh subagent (one per item,
      replying to `claude_code/replies.jsonl`), then read the replies back into a run.
      Whole item without `memory` only. Own's English reference was drafted by Claude, so compare it
      there with care; EB, ESS and ISSP have human references.
- [ ] Runs with the other context kinds (`preceding`, `block`); `page` waits for pages in
      the corpus.
- [ ] **Translator notes**: let the model add notes for the reviewer (ambiguities,
      uncertain terms) after its translation, in a `<translator_notes>` tag saved in
      `translations.json` and shown in the dashboard. After the new prompts have been
      tried without it. Part by part, the reply would then be read by tag too.
- [ ] **Register for en-nl**: no Dutch fielding has `register` yet ("u" or "je"); set it
      before an en-nl run with the new prompts.
- [ ] Dedicated translation models (translategemma, Hy-MT2) expect their own prompt
      format and may ignore the instructions and context tags; untested.
- [ ] Intros: the code handles them (`text`), untested since the corpus has none yet.
- [ ] More runs: en-nl, ESS and ISSP. So far only EB nl-en.
- [ ] `test_string.R` checks a prompt on a handful of items that went wrong: watch for
      tuning the prompt to one model and to the items it's scored on.
- [ ] Decide whether `runs/` goes into git.
- [ ] Scoring: nothing compares translations with references yet.

## Other

- [ ] Look at the dashboard: it only passed a typecheck after the blocks and intros
      change, and again after it started showing runs.
- [ ] README Status section: say where the project stands instead of only pointing to
      `programs.md` and `schema.md`.
