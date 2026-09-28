# Translate the corpus with a local model served by LM Studio: an example of a
# benchmark run. Every source–translation pair in corpus/*/pairs.json gets a model
# translation, in the direction set below:
#
#   en-nl  translate the English source into Dutch; the fielded Dutch is the reference
#   nl-en  translate the fielded Dutch back into English; the English source is the
#          reference. Where the Dutch is a deliberate adaptation, its faithful version
#          is translated instead. Translator guidance is left out: it explains the
#          English, which is now the answer.
#
# Run it from the repo root with the LM Studio server on, top to bottom.
#
# Writes to runs/<run_id>/:
#   run.json           the model, direction, settings and prompt, so the run can be
#                      reproduced
#   translations.json  one record per pair, with the same fields as an item in
#                      items.json, keyed by the item_id of the reference it should be
#                      compared with; input_item_id is the item that was translated
#
# Scoring is left to whoever reads the output. For en-nl, score against the pair's
# `faithful` where it has one. Report the two directions separately: the English is the
# original, not a translation of the Dutch.

library(tidyverse)
library(jsonlite)
library(ellmer) # 0.5.0 or later, for chat_lmstudio()

# Settings ----------------------------------------------------------------------------

model <- "google/gemma-3-12b" # see models_lmstudio() for the models you have
temperature <- 0
direction <- "en-nl" # or "nl-en"
run_id <- str_c(Sys.Date(), "_", direction, "_", str_replace_all(model, "[^A-Za-z0-9.]+", "-"))

from <- str_split_1(direction, "-")[1]
to <- str_split_1(direction, "-")[2]

language_names <- c(en = "English", nl = "Dutch", de = "German", fr = "French")
country_names <- c(NL = "the Netherlands", BE = "Belgium", DE = "Germany")

system_prompt <- str_squish("
  You are a professional survey translator. Translate the survey item you are given
  faithfully, so that it measures the same thing in the target language as in the
  source. Keep the meaning, the tone and the response scale; do not add, drop or
  explain anything. Give exactly as many response options as the source, in the same
  order. Translate interviewer instructions too, following the source's typography
  (capitals stay capitals). Keep ellipses and the punctuation of read-out options.
  Translator guidance, when given, explains the source and is not to be translated.
")

# Corpus ------------------------------------------------------------------------------

programs <- c("ess", "eb", "issp")

# One record per source–translation pair, with the source's placeholders already filled
# in for the translation's fielding (see corpus/schema.md, pairs.json)
pairs <- map(programs, \(p) read_json(file.path("corpus", p, "pairs.json"))) |>
  list_flatten()

# For a quick try, take only the first few pairs
# pairs <- pairs[1:5]

# Model -------------------------------------------------------------------------------

chat <- chat_lmstudio(
  model = model,
  system_prompt = system_prompt,
  params = params(temperature = temperature)
)

# The shape of the answer: the fields of a translation object
answer_type <- type_object(
  stem = type_string("The translated battery stem, if the source has one.", required = FALSE),
  question_text = type_string("The translated question."),
  response_options = type_array(
    type_string(),
    "The translated response options, as many and in the same order as the source."
  ),
  instructions = type_string("The translated instructions; empty if the source has none.")
)

# Translate ---------------------------------------------------------------------------

results <- list()
references <- list() # the reference question, for the check below

for (pair in pairs) {
  source <- pair$source
  # The fielded translation, or its faithful version where it is a deliberate adaptation
  translation <- list_modify(pair$translation, !!!(pair$faithful %||% list()))

  # Which side is translated and which is the reference to compare against
  if (source$language == from && translation$language == to) {
    input <- source
    reference <- translation
  } else if (source$language == to && translation$language == from) {
    input <- translation
    reference <- source
  } else {
    next
  }
  message(input$item_id)

  stem <- input$stem %||% ""
  response_options <- as.character(unlist(input$response_options))

  prompt <- str_c(
    "Translate this survey item from ", language_names[from], " into ", language_names[to],
    if (!is.null(translation$country)) {
      str_c(". The survey is fielded in ", country_names[translation$country])
    },
    ".\n\n",
    if (stem != "") str_c("Stem: ", stem, "\n"),
    "Question: ", input$question_text, "\n",
    "Response options:\n", str_c("- ", response_options, "\n", collapse = ""),
    "Instructions: ", input$instructions, "\n",
    if (!is.null(input$translator_guidance)) {
      str_c("\nTranslator guidance:\n", input$translator_guidance, "\n")
    }
  )

  chat$set_turns(list()) # every item starts a fresh conversation
  answer <- chat$chat_structured(prompt, type = answer_type)

  answer_options <- as.character(unlist(answer$response_options))
  notes <- ""
  if (length(answer_options) != length(response_options)) {
    notes <- str_c(
      "Model gave ", length(answer_options), " response options; the source has ",
      length(response_options), "."
    )
  }

  results[[reference$item_id]] <- list(
    item_id = reference$item_id,
    input_item_id = input$item_id,
    survey_id = reference$survey_id,
    stem = if (stem != "") answer$stem,
    question_text = answer$question_text,
    response_options = I(answer_options),
    instructions = answer$instructions,
    notes = notes
  ) |>
    compact()
  references[[reference$item_id]] <- reference$question_text
}

# Check -------------------------------------------------------------------------------

# The model's question next to the reference, to read through
comparison <- tibble(
  item_id = names(results),
  model = map_chr(results, "question_text"),
  reference = unlist(references[item_id]),
  notes = map_chr(results, "notes")
)

View(comparison)

# Save --------------------------------------------------------------------------------

run_dir <- file.path("runs", run_id)
dir.create(run_dir, recursive = TRUE)

write_json(
  list(
    run_id = run_id,
    date = as.character(Sys.Date()),
    corpus_commit = system("git rev-parse HEAD", intern = TRUE),
    provider = "LM Studio",
    model = model,
    direction = direction,
    temperature = temperature,
    system_prompt = system_prompt,
    prompt = "See the Translate section of scripts/translate.R"
  ),
  file.path(run_dir, "run.json"),
  auto_unbox = TRUE, pretty = TRUE
)

write_json(
  unname(results),
  file.path(run_dir, "translations.json"),
  auto_unbox = TRUE, pretty = TRUE
)
