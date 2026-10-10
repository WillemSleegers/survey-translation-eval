# Translate a few items with a model, to try out a model, a prompt or a context on the
# items that go wrong in a run. Each item is translated part by part with the same
# prompts and context as in a run (see scripts/translate.R). Run from the repo root: the
# settings and test_item() first, then any item on its own.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

# The kinds of context to give, any of context_kinds (see scripts/translate.R)
context <- default_context
reuse <- FALSE # TRUE: a stem, question or options translated before get that translation

# For a hand-typed item only; an item from the corpus is translated into the other
# language of its pair, with its pair's fielding and context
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

pairs <- read_pairs(c("ess", "eb", "issp"))
lookup <- set_names(pairs, map_chr(pairs, pair_key))

# With reuse, the translations so far; run cache <- new_cache() to start over
cache <- if (reuse) new_cache()

# Translate an item with the settings above and print the translation. item is an
# item_id from the corpus (e.g. "eb1002_qa1_2_nl"), or a hand-typed list of stem,
# question and options, which gets only the item and translated context.
test_item <- function(item) {
  if (is.character(item)) {
    pair <- detect(pairs, \(pair) item %in% c(pair$source_id, pair$target_id))
    if (is.null(pair)) {
      stop("No item ", item, " in the corpus")
    }
    side <- if (item == pair$source_id) "source" else "target"
    other <- setdiff(c("source", "target"), side)
    item_from <- pair[[str_c(side, "_language")]]
    item_to <- pair[[str_c(other, "_language")]]
    item_fielding <- pair_fielding(pair, item_to)
    sections <- pair_context(pair, context, side, lookup)
    item <- pair[[side]]
  } else {
    item_from <- from
    item_to <- to
    item_fielding <- fielding
    sections <- character()
  }

  translation <- translate_item(
    chat,
    item,
    item_from,
    item_to,
    fielding = item_fielding,
    context = context,
    sections = sections,
    system_prompt = system_prompt,
    part_prompt = part_prompt,
    options_prompt = options_prompt,
    cache = cache
  )
  cat(map2_chr(translation, names(translation), format_part), sep = "\n")
  invisible(translation)
}

# Items -------------------------------------------------------------------------------

# "Helemaal niet tevreden" (not at all satisfied) becomes "completely dissatisfied",
# changing the scale; "over het geheel genomen" (on the whole) was dropped before the
# part-by-part prompts
test_item("eb1002_d70_nl")

# The QA1 battery: its stem got worded differently from item to item ("assess", "rate")
test_item("eb1002_qa1_1_nl")
test_item("eb1002_qa1_2_nl")
test_item("eb1002_qa1_3_nl")
test_item("eb1002_qa1_4_nl")
test_item("eb1002_qa1_5_nl")
test_item("eb1002_qa1_6_nl")
