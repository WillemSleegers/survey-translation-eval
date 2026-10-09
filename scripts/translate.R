# Functions for translating the corpus with a language model: a benchmark run. Every
# pair in corpus/*/pairs.json gets a model translation, in one direction:
#
#   en-nl  translate the English source into Dutch; the fielded Dutch is the reference
#   nl-en  translate the Dutch back into English; the English source is the reference
#
# Where the Dutch is a deliberate adaptation, pairs.json already holds its faithful
# version, so that is what is translated (nl-en) or compared against (en-nl).
#
# The model is any ellmer chat object. Source this file and call run_translation(); see
# scripts/run_translation.R for the settings of a run. Paths are relative to the repo
# root.
#
# run_translation() writes to runs/<run_id>/:
#   run.json           the provider, model, settings, direction and prompts, so the run
#                      can be reproduced
#   translations.json  one record per pair: input_id (the item translated), reference_id
#                      (the item to compare with), adapted, and the translation as stem,
#                      question and options, the same shape as a pair's source and target
#
# Scoring is left to whoever reads the output. Report the two directions separately: the
# English is the original, not a translation of the Dutch.

library(tidyverse)
library(jsonlite)
library(ellmer)

# Functions ---------------------------------------------------------------------------

language_names <- c(en = "English", nl = "Dutch", de = "German", fr = "French")

default_system_prompt <- str_squish(
  "
  You are a professional survey translator. Translate the survey item you are given
  faithfully, so that it measures the same thing in the target language as in the
  source. Keep the meaning, the tone and the response scale; do not add, drop or
  explain anything. Give exactly as many response options as the source, in the same
  order. Keep the source's typography, ellipses and the punctuation of read-out options.
"
)

# The prompt for each item, filled in by translate_item(). Placeholders: {from} and {to}
# (language names), {stem} ("Stem: …" and a newline, or nothing when the item has no
# stem), {question}, and {options} (the response options as a list under "Response
# options:", or "Response options: none"). A literal brace is written doubled: {{ }}.
default_item_prompt <- "Translate this survey item from {from} into {to}.

{stem}Question: {question}
{options}"

# The shape of the answer: the shape of a pair's source and target
answer_type <- type_object(
  stem = type_string(
    "The translated battery stem; empty if the source has none."
  ),
  question = type_string("The translated question."),
  options = type_array(
    type_string(),
    "The translated response options, as many and in the same order as the source."
  )
)

# All pairs of the given programs, each with its group's languages
read_pairs <- function(programs) {
  map(programs, \(program) {
    groups <- read_json(file.path("corpus", program, "pairs.json"))
    map(groups, \(group) {
      map(group$pairs, \(pair) {
        c(
          pair,
          group[c("source_language", "target_language")],
          program = program
        )
      })
    }) |>
      list_flatten()
  }) |>
    list_flatten()
}

# Translate one item ({stem, question, options}) from one language into another
translate_item <- function(chat, item, from, to, system_prompt, item_prompt) {
  options <- as.character(unlist(item$options))

  prompt <- str_glue(
    item_prompt,
    from = language_names[[from]],
    to = language_names[[to]],
    stem = if (item$stem != "") str_c("Stem: ", item$stem, "\n") else "",
    question = item$question,
    options = if (length(options) > 0) {
      str_c("Response options:\n", str_c("- ", options, collapse = "\n"))
    } else {
      "Response options: none"
    }
  )

  chat <- chat$clone()
  chat$set_system_prompt(system_prompt)
  chat$set_turns(list()) # every item starts a fresh conversation
  answer <- chat$chat_structured(prompt, type = answer_type)

  list(
    stem = if (item$stem != "") answer$stem else "",
    question = answer$question,
    options = as.character(unlist(answer$options))
  )
}

# Translate every pair in the given direction, e.g. "en-nl"
translate_pairs <- function(
  chat,
  pairs,
  direction,
  system_prompt,
  item_prompt
) {
  from <- str_split_1(direction, "-")[1]
  to <- str_split_1(direction, "-")[2]

  results <- list()

  for (pair in pairs) {
    # Which side is translated and which is the reference to compare against
    if (pair$source_language == from && pair$target_language == to) {
      input <- pair$source
      input_id <- pair$source_id
      reference_id <- pair$target_id
    } else if (pair$source_language == to && pair$target_language == from) {
      input <- pair$target
      input_id <- pair$target_id
      reference_id <- pair$source_id
    } else {
      next
    }
    message(input_id)

    translation <- translate_item(
      chat,
      input,
      from,
      to,
      system_prompt,
      item_prompt
    )

    n_input <- length(input$options)
    n_answer <- length(translation$options)
    notes <- if (n_answer != n_input) {
      str_c(
        "Model gave ",
        n_answer,
        " response options; the input has ",
        n_input,
        "."
      )
    } else {
      ""
    }

    results[[length(results) + 1]] <- list(
      input_id = input_id,
      reference_id = reference_id,
      adapted = pair$adapted,
      stem = translation$stem,
      question = translation$question,
      options = I(translation$options),
      notes = notes
    )
  }

  results
}

# Write run.json and translations.json to runs/<run_id>/
save_run <- function(
  results,
  chat,
  direction,
  programs,
  system_prompt,
  item_prompt,
  run_id
) {
  run_dir <- file.path("runs", run_id)
  dir.create(run_dir, recursive = TRUE, showWarnings = FALSE)

  write_json(
    list(
      run_id = run_id,
      date = as.character(Sys.Date()),
      corpus_commit = system("git rev-parse HEAD", intern = TRUE),
      provider = chat$get_provider()@name,
      model = chat$get_model(),
      params = chat$get_model_object()@params,
      direction = direction,
      programs = I(programs),
      system_prompt = system_prompt,
      item_prompt = item_prompt
    ),
    file.path(run_dir, "run.json"),
    auto_unbox = TRUE,
    pretty = TRUE
  )

  write_json(
    results,
    file.path(run_dir, "translations.json"),
    auto_unbox = TRUE,
    pretty = TRUE
  )

  invisible(run_dir)
}

# A run: translate the pairs of the given programs and save them to runs/<run_id>/.
# item_prompt is a template; see default_item_prompt for its placeholders. n takes only
# the first n pairs, for a quick try. Returns the translations.
run_translation <- function(
  chat,
  direction,
  programs = c("ess", "eb", "issp"),
  system_prompt = default_system_prompt,
  item_prompt = default_item_prompt,
  run_id = NULL,
  n = NULL
) {
  run_id <- run_id %||%
    str_c(
      Sys.Date(),
      "_",
      direction,
      "_",
      str_replace_all(chat$get_model(), "[^A-Za-z0-9.]+", "-")
    )

  pairs <- read_pairs(programs)
  if (!is.null(n)) {
    pairs <- head(pairs, n)
  }

  results <- translate_pairs(chat, pairs, direction, system_prompt, item_prompt)
  run_dir <- save_run(
    results,
    chat,
    direction,
    programs,
    system_prompt,
    item_prompt,
    run_id
  )
  message("Saved to ", run_dir)

  invisible(results)
}

# The model's question next to the reference's, to read through
compare_translations <- function(results, programs = c("ess", "eb", "issp")) {
  references <- read_pairs(programs) |>
    map(\(pair) {
      tibble(
        id = c(pair$source_id, pair$target_id),
        reference = c(pair$source$question, pair$target$question)
      )
    }) |>
    list_rbind()

  tibble(
    input_id = map_chr(results, "input_id"),
    reference_id = map_chr(results, "reference_id"),
    model = map_chr(results, "question"),
    notes = map_chr(results, "notes")
  ) |>
    left_join(references, by = c("reference_id" = "id")) |>
    relocate(reference, .after = model)
}
