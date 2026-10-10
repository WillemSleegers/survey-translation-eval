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

# "Helemaal niet tevreden" (not at all satisfied) becomes "completely dissatisfied",
# changing the scale; "over het geheel genomen" (on the whole) was dropped before the
# part-by-part prompts
eb1002_d70_nl <- list(
  stem = "",
  question = "Bent u over het geheel genomen zeer tevreden, tamelijk tevreden, niet zo tevreden of helemaal niet tevreden met het leven dat u leidt?",
  options = c("Zeer tevreden", "Tamelijk tevreden", "Niet zo tevreden", "Helemaal niet tevreden")
)
test_item(eb1002_d70_nl)

# The QA1 battery: its stem got worded differently from item to item ("assess", "rate")
qa1_stem <- "Hoe beoordeelt u de huidige stand van zaken op elk van de volgende gebieden?"
qa1_options <- c("Zeer goed", "Tamelijk goed", "Tamelijk slecht", "Zeer slecht")

eb1002_qa1_1_nl <- list(
  stem = qa1_stem,
  question = "De situatie in Nederland in het algemeen",
  options = qa1_options
)
test_item(eb1002_qa1_1_nl)

eb1002_qa1_2_nl <- list(
  stem = qa1_stem,
  question = "De economische situatie in Nederland",
  options = qa1_options
)
test_item(eb1002_qa1_2_nl)

eb1002_qa1_3_nl <- list(
  stem = qa1_stem,
  question = "De situatie van de Europese economie",
  options = qa1_options
)
test_item(eb1002_qa1_3_nl)

eb1002_qa1_4_nl <- list(
  stem = qa1_stem,
  question = "De situatie wat uw eigen werk betreft",
  options = qa1_options
)
test_item(eb1002_qa1_4_nl)

eb1002_qa1_5_nl <- list(
  stem = qa1_stem,
  question = "De financiële situatie van uw eigen huishouden",
  options = qa1_options
)
test_item(eb1002_qa1_5_nl)

eb1002_qa1_6_nl <- list(
  stem = qa1_stem,
  question = "De werkgelegenheidssituatie in Nederland",
  options = qa1_options
)
test_item(eb1002_qa1_6_nl)
