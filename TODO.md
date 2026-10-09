# TODO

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
- [ ] More sources: EU-SILC and the World Values Survey are not yet checked. LISS and CBS
      need someone to request access by hand.
- [ ] ISSP 2014: look for a corrected edition of the source questionnaire (the one used is
      the "version voted April 30, 2013").
- [ ] More languages and rounds; everything is EN → NL now.

## Translation runs (`scripts/translate.R`)

- [ ] **Context as a parameter**: `run_translation(..., context = ...)` choosing from
      `block`, `preceding`, `page`, `guidance`, `instructions`, `survey`, and translation
      memory (fielded targets of `context.block.before`, reported as its own condition).
- [ ] **JSON-based item prompt**: give the model the element as JSON and ask for the same
      shape back, with a `{context}` placeholder. Needed for intros, and makes adding
      `instructions` to the answer shape straightforward.
- [ ] **Intro pairs**: `translate_item()` assumes a question and will break on them.
- [ ] Plain-text mode for dedicated translation models (translategemma, Hy-MT2), which
      expect their own prompt format and won't return structured output.
- [ ] First real run. Set `model` in `run_translation.R` to a model you have; the default
      `google/gemma-3-12b` isn't downloaded.
- [ ] Scoring: nothing compares translations with references yet.

## Other

- [ ] Look at the dashboard: it only passed a typecheck after the blocks and intros change.
- [ ] README Status section: say where the project stands instead of only pointing to
      `programs.md` and `schema.md`.
