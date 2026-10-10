# Translate a few items with a model, to try out a model or a prompt on the items that go
# wrong in a run. Each item is translated part by part with the same prompts as in a run
# (see scripts/translate.R). Run from the repo root: the settings and test_item() first,
# then any item on its own.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

from <- "nl"
to <- "en"
fielding <- "" # e.g. "It will be answered by respondents in the Netherlands.\n"

system_prompt <- default_system_prompt
part_prompt <- default_part_prompt
options_prompt <- default_options_prompt

# Any ellmer chat object; see models_lmstudio() for the models you have.
# reasoning_effort "none" turns thinking off (see scripts/run_translation.R).
chat <- chat_lmstudio(
  model = "google/gemma-4-e4b",
  params = params(temperature = 0),
  api_args = list(reasoning_effort = "none")
)

# Translate an item with the settings above and print the translation
test_item <- function(item) {
  translation <- translate_item(
    chat,
    item,
    from,
    to,
    fielding = fielding,
    context = "",
    system_prompt = system_prompt,
    part_prompt = part_prompt,
    options_prompt = options_prompt
  )
  cat(map2_chr(translation, names(translation), format_part), sep = "\n")
  invisible(translation)
}

# Items -------------------------------------------------------------------------------

# Left in Dutch in the EB nl-en runs
eb1002_qa3_nl <- list(
  stem = "",
  question = "Wat zijn volgens u momenteel de twee belangrijkste zaken die in Nederland spelen?",
  options = c(
    "Criminaliteit", "De economische situatie",
    "Stijgende prijzen/inflatie/kosten van levensonderhoud", "Belastingen",
    "Werkloosheid", "Terrorisme", "Huisvesting", "Staatsschuld", "Immigratie",
    "Gezondheid", "Het onderwijsstelsel", "Pensioenen",
    "Het milieu en klimaatverandering", "Energievoorziening",
    "De internationale situatie"
  )
)
test_item(eb1002_qa3_nl)

eb1002_qc6_nl <- list(
  stem = "",
  question = "Welke waarden zijn voor u persoonlijk het belangrijkst uit de onderstaande lijst?",
  options = c(
    "De rechtsstaat", "Respect voor menselijk leven", "Mensenrechten",
    "Individuele vrijheid", "Democratie", "Vrede", "Gelijkheid",
    "Solidariteit, steun aan anderen", "Tolerantie", "Godsdienst", "Zelfontplooiing",
    "Respect voor andere culturen", "Respect voor onze planeet"
  )
)
test_item(eb1002_qc6_nl)

# "over het geheel genomen" (on the whole) dropped in the EB nl-en runs
eb1002_d70_nl <- list(
  stem = "",
  question = "Bent u over het geheel genomen zeer tevreden, tamelijk tevreden, niet zo tevreden of helemaal niet tevreden met het leven dat u leidt?",
  options = c("Zeer tevreden", "Tamelijk tevreden", "Niet zo tevreden", "Helemaal niet tevreden")
)
test_item(eb1002_d70_nl)

# Response options added to the question (QA2) or stem (QB8) in the first part-by-part
# run
eb1002_qa2_1_nl <- list(
  stem = "Wat zijn uw verwachtingen voor de komende 12 maanden: zullen de komende 12 maanden beter, slechter of hetzelfde zijn als het gaat om …",
  question = "Uw leven in het algemeen?",
  options = c("Beter", "Slechter", "Hetzelfde")
)
test_item(eb1002_qa2_1_nl)

eb1002_qb8_1_nl <- list(
  stem = "Geef voor de volgende stellingen aan of u het er helemaal mee eens, eerder mee eens, eerder mee oneens of helemaal mee oneens bent.",
  question = "Immigranten leveren een positieve bijdrage aan Nederland",
  options = c("Helemaal mee eens", "Eerder mee eens", "Eerder mee oneens", "Helemaal mee oneens")
)
test_item(eb1002_qb8_1_nl)
