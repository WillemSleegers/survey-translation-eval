# TODO

The reasons behind these tasks, and what the runs so far found:
`RESEARCH_QUESTIONS.md`.

## Next

1. **Word diff in the corpus view**: with a run in one column and its reference
   in the other, mark the words that differ (dropped, added), computed in the
   dashboard, so a small change such as "Volledig" for "Helemaal tevreden" or
   "uren" for "uur" stands out while reading. Scores stay on the Runs page: a
   score per field next to the text (tried as a rail at the card's edge) was
   dropped, since on short fields it doesn't tell a synonym from an error.
2. **Rerun gemma-4-12b and gemma-4-26b** on own nl-en, whole items; what to
   check is under "Translating for fielding".
3. **gemma-4-26b won't load** on the PC: LM Studio says it needs 34.6 GB, though
   it loaded on 2026-10-12. Check its context length.
4. **Items not tuned on**: a run on `gm` nl-en, for a go/no-go on a model.
5. **Dedicated translation models** (TranslateGemma, Hunyuan-MT), each with its
   own prompt format.

## Translation runs

- [ ] **Claude as a ceiling**: a run through the API (`chat_anthropic()`), whole
      items, on own nl-en and `gm` nl-en.
- [ ] **A Claude Code run** with `scripts/claude_code_run.R`: ready, never run.
- [ ] **Try `checks = TRUE`** on a model.
- [ ] **Consistency within a battery**: `reuse = TRUE`, `memory` and a battery
      as one unit, which isn't built.
- [ ] **Recheck lowercase battery items** part by part with the current prompts.
- [ ] **Other context kinds**: `preceding` and `block`.
- [ ] **More general models**: qwen3-4b-2507, llama-3.2-1b and -3b, smollm3-3b.
- [ ] **More directions and surveys**: en-nl (set `register`, "u" or "je", in
      the Dutch briefs first), ESS and ISSP.
- [ ] **Intros**: check how a run translates them.
- [ ] **Translator notes**: let the model add notes for the reviewer in a
      `<translator_notes>` tag, saved in the run and shown in the dashboard.
- [ ] **Default programs**: add `gm` and `own` to `run_translation()`'s default
      `programs` in `translate.R` and the Docs page.
- [ ] **Scoring**: `scripts/score.R` saves exact match, a normalized match, BLEU,
      chrF, TER and (with the server) BERTScore per field and option to
      `scores/<run_id>.json`, shown on the dashboard's Runs page. Score each new
      run; COMET joins when ditto has it. What's next is under "Measuring".

## Corpus

- [ ] **Intros and pages: a PDF pass per program**, adding the intros (`kind:
      "intro"`) and pages where the document shows layout, and reviewing the
      blocks, since intros mark where a block starts:
  - [ ] ESS10
  - [ ] EB 100.2
  - [ ] ISSP 2014 Citizenship II (the Dutch paper questionnaire has real pages)
- [ ] **Pages in CAPI/CAWI**: ESS10 and the EB spec define no screens; leave
      `page` empty or adopt a convention.
- [ ] **Review the English of `own`** (Claude's draft) before using it as a
      reference.
- [ ] **LISS**: ask Centerdata for permission to use the Core Study codebooks.
- [ ] **ISSP 2014**: look for a corrected edition of the source questionnaire.
- [ ] **More sources**: EU-SILC and the World Values Survey aren't checked yet.

## Other

- [ ] **Look at the dashboard**: it has only been typechecked since the blocks
      and intros change and since it started showing runs.
- [ ] **Rename `{fielding}` and `fielding_sentences`** in `translate.R` and the
      dashboard: they now mean what the version's brief gives. Runs in git
      history record `fielding_sentences`.
- [ ] **Rewrap the scripts' comments at 80 characters.**
