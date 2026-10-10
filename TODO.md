# TODO

## Next

Whole-item mode is in (`unit = "item"`, run `2026-10-10-1403`): no lowercase battery
items, but QB7 left in Dutch and batteries still inconsistent. With gemma-4-e4b neither
unit translates everything and keeps batteries consistent. Decide between working around
the model (see "Untranslated parts" and "Consistency within a battery" below) and trying
a newer, larger open model first (see "Models").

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
      shared stem and scale get worded differently from item to item (EB QA1 stem, QC1
      scale), in both units. Options, most direct first:
  - Part by part with `reuse = TRUE`: the stem and scale translated once, with the
    battery's first item, and reused. Exists, never run; compare with `2026-10-10-1341`.
  - A battery as one unit (`unit = "battery"`): stem, scale and every item's question in
    one request, one `<question>` tag per item, split back into items when read.
    Consistent by construction, and the tags should keep the capitals as in item mode.
  - The model's own translations of the block's earlier items as context: a nudge, no
    guarantee.
- [ ] **Battery items start lowercase** ("your life in general?") part by part, read as a
      continuation of the English stem ending in "…" in the context (without the
      translated stem they start with a capital). "battery item" in `{part}` and "the
      first letter" in the system prompt took it from 12 items to 5 (`2026-10-10-1341`);
      an instruction after `</translate>` to 1 in tests. Whole items have none. Not worth
      more prompt tuning for one small model; ignore the first letter's case in scoring.
- [ ] **Untranslated parts.** Whole items can come back partly in Dutch: QB7_1 and QB7_2
      in `2026-10-10-1403` (stem and question; the stem garbled, "Geef aan" became
      "Indiqueer"). Options:
  - Retry: resend an item whose part comes back untranslated, or fall back to part by
    part (which translated QB7), and say so in `notes`.
  - Better detection: the notes only catch a part identical to the input, so QB7's
    garbled stem slipped through. Check for common words of the input language ("de",
    "het", "van", "een", "u") in the output.
  - An instruction after `</translate>` ("Translate every part into English"); weak, as
    the earlier whole-item runs had "Answer in {to}." and still left items in Dutch.
- [ ] **Flag extra lines**: a stem or question that comes back with extra lines (response
      options added) isn't flagged.
- [ ] **Models.** Everything so far is gemma-4-e4b, a 4B model; the problems above may be
      its limits rather than the prompt's. Try a newer, larger open model before tuning
      more. The Mac (M1 Pro, 16 GB) fits about 12–14B at 4-bit. Downloaded:
      translategemma-12b-it and -4b-it (own prompt format, see below), qwen3-4b-2507,
      llama-3.2-1b/3b, smollm3-3b. Check LM Studio for newer 8–14B models.
- [ ] Runs with the other context kinds (`preceding`, `block`, `instructions`,
      `guidance`, `memory`); `page` waits for pages in the corpus. Report `memory` as its
      own condition: for nl-en it shows the reference, so it inflates scores.
- [ ] Dedicated translation models (translategemma, Hy-MT2) expect their own prompt
      format and may ignore the instructions and context tags; untested.
- [ ] Intros: the code handles them (`text`), untested since the corpus has none yet.
- [ ] More runs: en-nl, ESS and ISSP, other models. So far only EB nl-en with
      gemma-4-e4b.
- [ ] `test_string.R` checks a prompt on a handful of items that went wrong: watch for
      tuning the prompt to one model and to the items it's scored on.
- [ ] Decide whether `runs/` goes into git.
- [ ] Scoring: nothing compares translations with references yet.

## Other

- [ ] Look at the dashboard: it only passed a typecheck after the blocks and intros
      change, and again after it started showing runs.
- [ ] README Status section: say where the project stands instead of only pointing to
      `programs.md` and `schema.md`.
