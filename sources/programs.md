# Survey programs

Where each survey in the corpus came from, with its documents and licensing
terms, and the candidate sources checked so far. How the files are written is in
`corpus/README.md`. Licensing terms were checked on 2026-09-24 via web search:
verify current terms before importing at scale.

## European Social Survey (ESS)

- English source questionnaire plus national translations per round, published
  as free PDFs, no signup:
  https://www.europeansocialsurvey.org/methodology/source-questionnaire
- Documentation is **CC BY-SA 4.0**; data is CC BY-NC-SA 4.0. Questionnaire PDFs
  fall under documentation: attribute the round and ESS.
- **In the corpus**: all of ESS Round 10 core sections A and B, English source
  and Dutch (NL), transcribed verbatim from the two PDFs below. Left out: B14
  and B24 (party lists are country-specific, not translations).
  - English source:
    https://www.europeansocialsurvey.org/sites/default/files/2023-06/ESS-Round-10-Source-Questionnaire_FINAL_A.pdf
  - Dutch (NL) fielded:
    https://stessrelpubprodwe.blob.core.windows.net/data/round10/fieldwork/netherlands/ESS10_questionnaires_NL.pdf
  - Variable names from the ESS10 codebook:
    https://stessrelpubprodwe.blob.core.windows.net/data/round10/survey/ESS10_appendix_a7_e03_2.pdf
- The English is British: the source writes "organisation". Its
  `source_language` is `en-GB` (2026-10-26).

## ISSP (International Social Survey Programme)

- English master questionnaire plus national-team translations, free PDFs, no
  signup, e.g.
  https://issp.org/wp-content/uploads/2022/09/ISSP2023_NatIdCit_source-questionnaire_final_corrected_5.9.2022_V2.pdf
- No explicit reuse license found for the questionnaire text itself (data and
  documentation said to be "available free of charge", not under a stated CC
  license). Attribute and cite ISSP and the round; don't treat as clearly
  open-licensed. The survey's `license` records that no license is stated.
- **In the corpus**: all of ISSP 2014 Citizenship II (60 core items plus the 4
  optional media items), English source and Dutch (NL).
  - English source: https://access.gesis.org/dbk/58833. This is the "version
    voted April 30, 2013"; a later corrected edition may exist, not found.
  - Dutch (NL): https://access.gesis.org/dbk/58879, a self-completion paper
    questionnaire (VU Amsterdam) that fields National Identity III (section K)
    and Citizenship II (section L, `L1a`… mapping onto Q1–Q64) together.
  - The source's `(COUNTRY)` is normalised to `[country]`. The source's
    interviewer notes go into `translator_guidance`, marked `Interviewer note:`,
    since the Dutch self-completion version has no interviewer.
- The English is British: an ISSP source questionnaire writes "would you vote in
  favour or would you vote against?", and Citizenship II's "organization" is
  also Oxford spelling. Its `source_language` is `en-GB` (2026-10-26).
- **Newer rounds for the Netherlands**: since about 2015 the Dutch ISSP has been
  fielded in the LISS panel. For 2021 GESIS only has a background-variables
  document (https://access.gesis.org/dbk/77870); no public Dutch module
  questionnaire was found for 2020–2023. The 2013/2014 combined questionnaire
  above is the newest public Dutch one found.

## Eurobarometer (EB)

- Standard Eurobarometer questionnaires are archived at GESIS per wave: a basic
  bilingual (English/French) questionnaire plus one country questionnaire per
  fielded language. Downloadable without signup from
  `access.gesis.org/dbk/<id>`.
- **CC BY 4.0**: GESIS reproduces them under licence from the European
  Commission, whose reuse policy (Decision 2011/833/EU) authorises reuse under
  CC BY 4.0.
  https://gesis.org/eurobarometer-data-service/survey-series/standard-special-eb/study-overview/copyright
- **In the corpus**: 11 questions of EB 100.2 (Oct–Nov 2023, GESIS ZA8779),
  English source and Dutch (NL): D70, D71, QA1–QA3, QB2, QB7, QB8, QC1, QC2,
  QC6.
  - English: https://access.gesis.org/dbk/77803 (basic bilingual questionnaire)
  - Dutch (NL): https://access.gesis.org/dbk/77847
- Things to know about these documents:
  - The English column of the basic questionnaire is Ireland's version ("the
    situation in Ireland"). Country mentions are replaced with `[country]`;
    affected items say so in `notes`.
  - They are scripting specs (CAPI and CAWI in one). Instructions are
    placeholders (`*?PipinInstruction8`) resolved per mode, and the resolved
    text is defined in English in both documents, so no Dutch instruction text
    exists. `instructions` is `""` on both sides; multi-answer limits and
    rotation go in the source `notes`.
  - The Netherlands fields EB online, so options follow the CAWI script: codes
    marked `HIDESPECIAL` (don't know, refusal, none, other) are left out.
  - Text is extracted from word coordinates (`pdftotext -bbox`, English column
    only), because `-layout` drops some grid headers in this PDF.
  - The English is British (Irish, as above): it writes "defence". Its
    `source_language` is `en-GB` (2026-10-26).

## Gezondheidsmonitor (GM, RIVM and the GGDs)

- The public health monitors run by the GGDs, GGD GHOR Nederland and RIVM.
  Questionnaires are written in **Dutch**, and the web versions can also be
  filled in in English, so these are real nl → en pairs.
- No open license. RIVM's terms (https://www.rivm.nl/disclaimer-copyright) keep
  all rights with RIVM, its clients or licensors, but allow information from
  RIVM publications to be reused if RIVM, the title and the year are cited. The
  PDFs carry no notice of their own.
- **In the corpus**: all of the Gezondheidsmonitor Jongvolwassenen 2024 (ages
  16–25, web): questions 1–123, the section intros, the supplementary and prize
  questions and the closing text, Dutch source and English.
  - Dutch:
    https://www.rivm.nl/sites/default/files/2025-02/Vragenlijst%20Gezondheidsmonitor%20Jongvolwassenen%202024.pdf
  - English:
    https://www.rivm.nl/sites/default/files/2025-02/Questionnaire%20Public%20Health%20Monitor%20Young%20Adults%202024.pdf
- Things to know:
  - Questions are numbered `Vraag 1` … `Vraag 123`, so `question_number` is the
    bare number and `item_id` adds a `q` (`gmjv2024_q23_nl`). The unnumbered
    supplementary and prize questions get the corpus's own labels `S1`, `S2`,
    `P1`, `P2`. Intros after the last question are `intro_end`, `intro_end_2`,
    ….
  - Both PDFs keep the Dutch scripting notes (`[Deze vraag alleen stellen als
    …]`), left out as routing. Repeated lead-ins (`Wat vind je van de volgende
    uitspraak?`, the MHI-5 and worry lead-ins) are `stem`. Help lines (Veilig
    Thuis, 113) and respondent-facing footnotes are `instructions`. No pages:
    the PDFs are specs, not screens.
  - Not every item has Dutch as its original language: Q26–30 are the MHI-5,
    whose English is the SF-36 original. Their `notes` say so, so they can be
    left out of an nl → en benchmark. Q37–38 seem adapted from the Brief
    Resilience Scale but don't use its English wording.
  - The English options for school types (Q8a, Q8b) add glosses (`Havo (senior
    general secondary education)`), kept as fielded.
  - The Dutch version has a GGD-panel sign-up after S2 that the English one
    lacks; left out.
  - The English is mostly British ("neighbour", "paediatric nurse", "GP"), but
    the consent text has "analyzed". Its brief's `target_language` is `en-GB`
    (2026-10-26).
- The Volwassenen en Ouderen monitor 2024 (18+) is the larger sibling: Dutch
  base questionnaire at
  https://www.rivm.nl/documenten/basisvragenlijst-gezondheidsmonitor-volwassenen-en-ouderen-2024,
  an English PDF apparently at GGD Regio Utrecht
  (https://ggdru.nl/thema/gezondheidsmonitor/), not checked.

## Own survey (`own`)

- A Dutch questionnaire written for this corpus, first on 2026-10-10: a
  general-population web survey with "u". No model can have seen it, and there
  are no licence questions; it is CC BY 4.0. There is no document beyond the
  corpus file.
- Written to test known problems as well as to cover the usual question types:
  battery stems ending in "…" with items that continue them (with verb-second
  word order, and as subordinate clauses); response options that complete the
  question's sentence; Dutch institutions, benefits and insurance terms
  (huurtoeslag, eigen risico, zzp'er, WW, AOW, Belastingdienst, geregistreerd
  partner, the school levels), each glossary entry in at least three items;
  false friends and idioms (familie/gezin, rondkomen, de eindjes aan elkaar
  knopen, gezellig), the generic "je", and Dutch number formatting. The source
  items' `notes` name the case each one tests.
- **The English is a draft reference written by Claude, not yet reviewed.** It
  assumes the same audience as the Gezondheidsmonitor's English version: English
  speakers living in the Netherlands. Dutch names they would see on official
  letters are kept in brackets (`State pension (AOW)`). Numbers follow English
  formatting (`€1,500`).

## Candidates not imported

- **LISS panel (CentERdata)**: real Dutch panel data and questionnaires,
  documentation in English and Dutch. The data archive needs a signed user
  statement (https://liss.statements.centerdata.nl/), not scriptable. But every
  Core Study wave has a Dutch and an English codebook holding the full
  questionnaire (question text, options, routing), downloadable without login
  and pairable by variable name (checked 2026-10-10). The questionnaires were
  "originally conducted in Dutch", so they would give real nl → en pairs, e.g.
  Work and Schooling wave 18 (2025):
  https://dataarchive.lissdata.nl/study-units/view/1636. Not imported: the
  codebooks say "© Centerdata. All rights reserved. No part of this publication
  may be reproduced … without the prior written permission of the publisher."
  Needs Centerdata's permission first.
- **CBS (Statistics Netherlands) social surveys**: no publicly downloadable
  questionnaires found for CBS's own household and social surveys, and no
  English versions. Worth checking directly if there is internal or professional
  access to real CBS questionnaire text.
- **Other Dutch-source candidates (checked 2026-10-10)**:
  - NELLS 2022 (DANS, CC0): Dutch questionnaire only, no English.
  - NKPS: English questionnaires are public on ggp-i.org, the Dutch ones only
    come with the data after registering.
  - Dutch Parliamentary Election Study: English codebooks, but no English
    questionnaire found.
- **Not yet checked**: EU-SILC (Eurostat), World Values Survey.
