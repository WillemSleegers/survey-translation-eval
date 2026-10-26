# TODO

## Next

Each item now gets only its own glossary entries, entries can be phrases as the
questionnaire has them, and the prompt no longer pushes towards stock phrases (see
`RESEARCH_QUESTIONS.md`, questions 6 and 7, for the 2026-10-12 runs). Next:

1. **Rerun gemma-4-12b and -26b** on own nl-en, whole items: the runs `1717` and `2317`
   had the agreement-scale entries (since removed), the old Dutch of Q16 and Q17 and
   the glossary before its review (2026-10-26), and predate the 34 items added that
   day, which put every glossary entry in at least three items, mostly mid-sentence;
   the runs were removed with the renumbering (in git history, `e7428d7`). Check that the scales and the options of Q6, Q21 and Q30 are capitalised,
   that entries written with a capital for an option ("WW-uitkering" → "Unemployment
   benefit (WW)") are lowercased mid-sentence (Q31, Q58g), and that Q22 reads "this
   level". Both runs added the Dutch in parentheses to entries without it (Q6
   "registered partner (geregistreerd partner)", Q13, Q49, Q56a); if they still do,
   it's a prompt problem, not the glossary's. The glossary no longer has the phrase
   entry for "gevolgd" (removed 2026-10-26: not a term); check whether Q21, Q23 and Q24
   read "attended" or "completed" without it. If "completed", the item's
   `translator_guidance` is the place to explain it, not the glossary.
2. **gemma-4-26b won't load** on the PC: LM Studio says it needs 34.6 GB, though it
   loaded on 2026-10-12. Check its context length in LM Studio.
3. **Items not tuned on** (`gm` nl-en), for a go/no-go on a model.
4. **Dedicated translation models** (TranslateGemma, Hunyuan-MT) with their own prompt
   format (question 6).

`checks = TRUE` (off by default) catches glossary misses and retries; untried on a
model.

- [ ] **Claude as a ceiling, through the API.** A full run with `chat_anthropic()` in
      `run_translation.R`, whole items with the default context (`memory` included),
      on own nl-en and on `gm` nl-en, since own's English reference was drafted by
      Claude. Six Claude Code subagents (2026-10-12) translated own Q16, Q17, Q21,
      Q28 and Q31a (now Q21, Q22, Q30, Q49, Q56a) cleanly, but that isn't a fair test (see README, "Claude Code
      instead of an API"), so it doesn't count as a result.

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
- [ ] **Review the English of `own`** (Claude's draft) before using it as a reference.
- [ ] `gm` and `own` aren't in the default `programs` of `scripts/translate.R`,
      `run_translation.R` and `test_string.R` yet.

## Translation runs (`scripts/translate.R`)

The runs cited below (`2026-10-10-…`) were removed on 2026-10-26; they are in
git history (`b963107`).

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
      the run's `translations` and shown in the dashboard. After the new prompts have been
      tried without it. Part by part, the reply would then be read by tag too.
- [ ] **Register for en-nl**: no Dutch version's brief has `register` yet ("u" or "je");
      set it before an en-nl run with the new prompts.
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
      `programs.md` and `schema.yaml`.
- [ ] **Rename `{fielding}` and `fielding_sentences`** in `translate.R`, the
      dashboard's Docs page and the README: they now mean what the version's
      brief gives (respondent_country, register, reading level, glossary), a
      leftover of the old structure. The runs record `fielding_sentences`, so
      the dashboard has to read both names.
- [ ] **Rewrap at 80 characters** the files still wrapped at about 88 (README,
      TODO, RESEARCH_QUESTIONS, the scripts' comments), so they don't break in
      an editor that wraps at 80.
