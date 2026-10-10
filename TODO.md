# TODO

## Next

Add a whole-item mode to `scripts/translate.R` as a run setting (research question 1 in
`RESEARCH_QUESTIONS.md`): the stem, question and response options in one request, plain
text in the same tagged prompt, with a fixed reply shape (`Question: …`, `Response
options:` numbered) that is parsed back. Then run Eurobarometer nl-en with it and compare
with the part-by-part run `2026-10-10-1053` in the dashboard.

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
      shared stem and scale get worded differently from item to item (EB QA1, QC2).
      `reuse = TRUE` now translates a battery's stem and scale once and reuses them; run
      EB nl-en with it and compare with `2026-10-10-1053`. Still open: the model's own
      translations of the block's earlier items as context.
- [ ] **Battery items start lowercase** ("your life in general?") since the tagged
      prompts, probably read as a continuation of the stem ending in "…".
- [ ] **Retry or flag bad replies**: a part returned untranslated is noted but not
      retried; a stem or question that comes back with extra lines (response options
      added) isn't flagged.
- [ ] Runs with the other context kinds (`preceding`, `block`, `instructions`,
      `guidance`, `memory`); `page` waits for pages in the corpus. Report `memory` as its
      own condition: for nl-en it shows the reference, so it inflates scores.
- [ ] Dedicated translation models (translategemma, Hy-MT2) expect their own prompt
      format and may ignore the instructions and context tags; untested.
- [ ] Intros: the code handles them (`text`), untested since the corpus has none yet.
- [ ] More runs: en-nl, ESS and ISSP, other models. So far only EB nl-en with
      gemma-4-e4b.
- [ ] Decide whether `runs/` goes into git.
- [ ] Scoring: nothing compares translations with references yet.

## Other

- [ ] Look at the dashboard: it only passed a typecheck after the blocks and intros
      change, and again after it started showing runs.
- [ ] README Status section: say where the project stands instead of only pointing to
      `programs.md` and `schema.md`.
