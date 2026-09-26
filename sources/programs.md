# Survey programs

Candidate sources for the corpus (see `corpus/<program>/items.json` per program), and
what's known about access and licensing.
Checked 2026-09-24 via web search — verify current terms before importing at scale.

## European Social Survey (ESS)

- English source questionnaire plus national translations per round, published as free
  PDFs, no signup: https://www.europeansocialsurvey.org/methodology/source-questionnaire
- The Netherlands participates, so Dutch translations exist for most rounds.
- Documentation is **CC BY-SA 4.0**; data is CC BY-NC-SA 4.0. Questionnaire PDFs fall
  under documentation — attribute the round and ESS.
- **Recommended first source**: clear license, no access barrier, has Dutch.
- **Pulled in (2026-09-25)**: 7 ESS Round 10 core items (A1, A2, A4/ppltrst, A5/pplfair,
  A6/pplhlp, B1/polintr, B2 political efficacy), each as an English source + Dutch (NL)
  fielded pair, transcribed verbatim from the two PDFs below. 14 records total in
  `corpus/ess/items.json`.
  - English source: https://www.europeansocialsurvey.org/sites/default/files/2023-06/ESS-Round-10-Source-Questionnaire_FINAL_A.pdf
  - Dutch (NL) fielded: https://stessrelpubprodwe.blob.core.windows.net/data/round10/fieldwork/netherlands/ESS10_questionnaires_NL.pdf
- **Extended (2026-09-26)**: all of ESS10 core sections A and B, 51 source items with a
  Dutch translation each. Text re-checked against the PDFs and made verbatim (see
  `corpus/schema.md` for transcription conventions). Variable names from the ESS10
  codebook: https://stessrelpubprodwe.blob.core.windows.net/data/round10/survey/ESS10_appendix_a7_e03_2.pdf
  Left out: B13 (voted in last election; its `[month/year]` placeholder has no
  per-fielding resolution in the schema yet), and B14/B24 (party lists are
  country-specific, not translations).

## ISSP (International Social Survey Programme)

- English master questionnaire plus national-team translations, free PDFs, no signup,
  e.g. https://issp.org/wp-content/uploads/2022/09/ISSP2023_NatIdCit_source-questionnaire_final_corrected_5.9.2022_V2.pdf
- No explicit reuse license found for the questionnaire text itself (data/documentation
  said to be "available free of charge", not under a stated CC license). Attribute and
  cite ISSP and the round; don't treat as clearly open-licensed.

## LISS panel (CentERdata, Dutch)

- Real Dutch panel data and questionnaires, documentation in English and Dutch.
- Requires signing a user statement to access the data archive
  (https://liss.statements.centerdata.nl/) — not scriptable, needs a person to register.
- Good real-Dutch source if someone already has (or gets) access; not automatable.

## CBS (Statistics Netherlands) social surveys

- Search did not turn up publicly downloadable full questionnaire PDFs for CBS's own
  household/social surveys (as opposed to mandatory business surveys, which are not
  useful here).
- Worth checking directly if there is internal or professional access to real CBS
  questionnaire text — likely higher-quality and more directly relevant than scraping
  external programs.

## Not yet checked

EU-SILC (Eurostat), Eurobarometer, World Values Survey — candidates for a later pass if
more sources are needed.
