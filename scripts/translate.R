# Functions for translating the corpus with a language model: a benchmark run. Every
# pair in corpus/*/pairs.json gets a model translation, in one direction:
#
#   en-nl  translate the English source into Dutch; the fielded Dutch is the reference
#   nl-en  translate the Dutch back into English; the English source is the reference
#
# Where the Dutch is a deliberate adaptation, pairs.json already holds its faithful
# version, so that is what is translated (nl-en) or compared against (en-nl).
#
# An item is translated part by part, each part in its own plain-text request: a
# question's stem (if it has one), then its question, then its response options (if it
# has any, all in one request, numbered); an intro's text. Each request gives the context
# first, then the part to translate on its own, so the model needs no structured output
# and any chat model can be used. Which context a run gives is a setting: by default the
# rest of the item, untranslated, and the parts translated so far; see context_kinds.
#
# With reuse, a part whose text was translated before in the run (the same battery stem,
# question or list of response options) gets that translation again instead of a new
# request. A battery's stem and scale are then translated once, with its first item, and
# its later items are translated with them as context, so they are worded the same
# throughout.
#
# The model is any ellmer chat object. Source this file and call run_translation(); see
# scripts/run_translation.R for the settings of a run. Paths are relative to the repo
# root.
#
# run_translation() writes to runs/<run_id>/:
#   run.json           the provider, model, settings (params and api_args), direction,
#                      context (the kinds given), reuse and prompts, so the run can be
#                      reproduced; part_prompts holds the part and options prompts as
#                      each fielding pair got them, filled in but for the item itself
#   translations.json  one record per pair: input_id (the item translated), reference_id
#                      (the item to compare with), adapted, and the translation as stem,
#                      question and options (an intro: text), the same shape as a pair's
#                      source and target
#
# Scoring is left to whoever reads the output. Report the two directions separately: the
# English is the original, not a translation of the Dutch.

library(tidyverse)
library(jsonlite)
library(ellmer)

# Functions ---------------------------------------------------------------------------

language_names <- c(en = "English", nl = "Dutch", de = "German", fr = "French")

country_names <- c(NL = "the Netherlands", BE = "Belgium", DE = "Germany", FR = "France")

default_system_prompt <- str_squish(
  "
  You are a professional survey translator. You translate a survey item one part at a
  time: its stem, its question or its response options, with the rest of the item given
  as context. Translate faithfully, so that the item measures the same thing in the
  target language as in the source. Keep the meaning, the tone and the response scale;
  do not add, drop or explain anything, and translate all of it, including qualifiers
  and hedges. Keep the source's typography, ellipses and the punctuation of read-out
  options.
"
)

# The prompts for each part of an item, filled in by translate_item(): the part prompt
# for a stem, question or intro, and the options prompt for the response options.
# The context goes between <context> tags and the text to translate last, between
# <translate> tags. Placeholders: {from} and {to} (language names), {fielding} (a
# sentence naming the country the translation will be fielded in, and a newline, or
# nothing when it has none; the survey isn't named, so a model translates rather than
# recalls a published version), {context} (see item_context(): the context kinds the run
# gives, each under its own heading, or "(none)"), {part} (battery
# stem, survey question or survey intro) and {text} (the part to translate; response
# options numbered, one per line: "1. …"). A literal brace is written doubled: {{ }}.
default_part_prompt <- "Translate the {part} between the <translate> tags from {from} into {to}. Use what is between the <context> tags only to understand it; don't translate that. Reply with the translation only.
{fielding}
<context>
{context}
</context>

<translate>
{text}
</translate>"

default_options_prompt <- "Translate the response options between the <translate> tags from {from} into {to}. Use what is between the <context> tags only to understand them; don't translate that. Reply with the translated options only, each on its own line after the same number.
{fielding}
<context>
{context}
</context>

<translate>
{text}
</translate>"

# The parts of an element, in the order they are translated
part_names <- c(
  stem = "battery stem",
  question = "survey question",
  options = "response options",
  text = "survey intro"
)

# The kinds of context a run can give with each part, in the order the prompt shows them:
#   preceding     up to 5 elements directly before the item, whatever their block
#   block         the other elements of the item's block, before and after it
#   page          the other elements on the item's page (no fielding has pages yet)
#   memory        the block's elements before the item with their fielded translations;
#                 for nl-en these are the reference, so it inflates scores
#   instructions  the interviewer or respondent instructions printed with the item
#   guidance      the program's translator guidance; only when translating the source,
#                 which it is about and often quotes
#   item          the item's other parts, untranslated
#   translated    the item's parts translated so far
# Everything but item and translated comes from the corpus (see pair_context()), so a
# hand-typed item gets only those two.
context_kinds <- c(
  "preceding", "block", "page", "memory", "instructions", "guidance", "item", "translated"
)

# What every part-by-part run had before the context became a setting
default_context <- c("item", "translated")

element_parts <- function(element) {
  if (!is.null(element$text)) {
    return("text")
  }
  c(
    if (element$stem != "") "stem",
    "question",
    if (length(element$options) > 0) "options"
  )
}

# The {fielding} sentence for a pair translated into `to`: the country of the fielding
# translated into. That is the target when translating the source, and otherwise the
# source, which has no country.
pair_fielding <- function(pair, to) {
  country <- if (pair$target_language == to) pair$country else ""
  if (country == "") {
    return("")
  }
  str_c(
    "It will be answered by respondents in ",
    if (country %in% names(country_names)) country_names[[country]] else country,
    ".\n"
  )
}

# How the prompt shows an element, or the parts of one: "Stem: …", "Question: …",
# "Response options:" with the options as a list below it, and "Intro: …"
format_part <- function(value, part) {
  switch(
    part,
    stem = str_c("Stem: ", value),
    question = str_c("Question: ", value),
    options = str_c("Response options:\n", str_c("- ", unlist(value), collapse = "\n")),
    text = str_c("Intro: ", value)
  )
}

format_element <- function(element) {
  parts <- element_parts(element)
  map2_chr(element[parts], parts, format_part) |>
    str_c(collapse = "\n")
}

# Where pairs are looked up by context: the fielding pair and the source_id
pair_key <- function(pair, source_id = pair$source_id) {
  str_c(pair$source_survey_id, ">", pair$target_survey_id, ":", source_id)
}

# A heading with elements (or other texts) below it, apart; nothing when there are none
format_section <- function(heading, texts) {
  if (length(texts) == 0) {
    return(character())
  }
  str_c(heading, "\n\n", str_c(texts, collapse = "\n\n"))
}

# The context sections for a pair from the corpus, of the kinds in context (see
# context_kinds), on the side translated from (side is "source" or "target"): a
# character vector, empty when there are none. lookup holds every pair by pair_key().
pair_context <- function(pair, context, side, lookup) {
  other <- setdiff(c("source", "target"), side)
  pairs <- function(ids) {
    map(ids, \(id) lookup[[pair_key(pair, id)]]) |>
      discard(is.null)
  }
  elements <- function(heading, ids) {
    pairs(ids) |>
      map_chr(\(context_pair) format_element(context_pair[[side]])) |>
      format_section(heading = heading)
  }
  page <- pair$context[[str_c(side, "_page")]]
  language <- function(side) {
    code <- pair[[str_c(side, "_language")]]
    if (code %in% names(language_names)) language_names[[code]] else code
  }
  instructions <- pair[[side]]$instructions %||% ""

  c(
    if ("preceding" %in% context) {
      elements("Directly before this item in the questionnaire:", pair$context$preceding)
    },
    if ("block" %in% context) {
      c(
        elements("Before this item in its block of questions:", pair$context$block$before),
        elements("After this item in its block of questions:", pair$context$block$after)
      )
    },
    if ("page" %in% context) {
      c(
        elements("Before this item on its page:", page$before),
        elements("After this item on its page:", page$after)
      )
    },
    if ("memory" %in% context) {
      pairs(pair$context$block$before) |>
        map_chr(\(context_pair) {
          str_c(
            language(side), ":\n", format_element(context_pair[[side]]), "\n\n",
            language(other), ":\n", format_element(context_pair[[other]])
          )
        }) |>
        format_section(heading = "Earlier items in this block and their translations:")
    },
    if ("instructions" %in% context && instructions != "") {
      str_c("Instructions printed with this item:\n\n", instructions)
    },
    if ("guidance" %in% context && side == "source" && (pair$guidance %||% "") != "") {
      str_c("Translator guidance for this item:\n\n", pair$guidance)
    }
  )
}

# A part or options prompt as a pair's fielding gets it: filled in but for the item
# itself, so {context}, {part} and {text} stay placeholders
fielding_prompt <- function(prompt, pair, from, to) {
  fielding <- pair_fielding(pair, to)
  str_glue(
    prompt,
    from = language_names[[from]],
    to = language_names[[to]],
    fielding = fielding,
    context = "{context}",
    part = "{part}",
    text = "{text}"
  ) |>
    as.character()
}

# All pairs of the given programs, each with its group's languages
read_pairs <- function(programs) {
  map(programs, \(program) {
    groups <- read_json(file.path("corpus", program, "pairs.json"))
    map(groups, \(group) {
      map(group$pairs, \(pair) {
        c(
          pair,
          group[c(
            "source_survey_id", "target_survey_id", "source_language", "target_language",
            "country"
          )],
          program = program
        )
      })
    }) |>
      list_flatten()
  }) |>
    list_flatten()
}

# The model's reply as text, without a thinking block. For response options, the
# numbered lines in order of their number, so a line around them ("Here are the
# translations:") is left out; a repeated number counts once. A reply without numbered
# lines is taken line by line, without list markers. A missing option shows in the count
# check of translate_pairs().
read_reply <- function(reply, part) {
  reply <- reply |>
    str_remove(regex("<think>.*?</think>", dotall = TRUE)) |>
    str_trim()
  if (part != "options") {
    return(reply)
  }

  lines <- str_split_1(reply, "\n") |>
    str_trim() |>
    discard(\(line) line == "")
  numbered <- str_match(lines, "^(\\d+)[.)]\\s*(.*)$")
  numbered <- numbered[!is.na(numbered[, 1]), , drop = FALSE]
  if (nrow(numbered) == 0) {
    return(str_remove(lines, "^[-*•]\\s+"))
  }
  numbered <- numbered[!duplicated(numbered[, 2]), , drop = FALSE]
  numbered[order(as.integer(numbered[, 2])), 3]
}

# Parts as the prompt lists them, under a heading; nothing when there are none
format_parts <- function(heading, parts) {
  if (length(parts) == 0) {
    return("")
  }
  str_c(heading, "\n", str_c(map2_chr(parts, names(parts), format_part), collapse = "\n"))
}

# The {context} text: the sections from the corpus (see pair_context()), the item's other
# parts, untranslated, and the parts translated so far, each under its own heading, or
# "(none)". rest and translated are empty lists when the run doesn't give them.
item_context <- function(sections, rest, translated) {
  sections <- c(
    sections,
    format_parts("The rest of this item:", rest),
    format_parts("Already translated:", translated)
  ) |>
    discard(\(section) section == "")
  if (length(sections) == 0) "(none)" else str_c(sections, collapse = "\n\n")
}

# Translate one element ({stem, question, options} or {text}) from one language into
# another, part by part. context is the kinds of context to give (see context_kinds), of
# which this uses item and translated; sections are the others, from pair_context().
# cache is an environment of the translations so far, by part and text, to reuse (see
# new_cache()), or NULL to translate every part anew. Returns the translated parts, with
# the names of the reused ones in attribute "reused".
translate_item <- function(
  chat,
  item,
  from,
  to,
  fielding,
  context,
  sections,
  system_prompt,
  part_prompt,
  options_prompt,
  cache = NULL
) {
  parts <- element_parts(item)
  translated <- list()
  reused <- character()

  for (part in parts) {
    # Worked out before str_glue(), which evaluates its arguments in order, so a later
    # one would see `part` and `context` already replaced
    part_context <- item_context(
      sections,
      if ("item" %in% context) item[setdiff(parts, part)] else list(),
      if ("translated" %in% context) translated else list()
    )
    text <- if (part == "options") {
      str_c(seq_along(item$options), ". ", unlist(item$options), collapse = "\n")
    } else {
      item[[part]]
    }

    key <- str_c(part, ":", text)
    if (!is.null(cache) && !is.null(cache[[key]])) {
      translated[[part]] <- cache[[key]]
      reused <- c(reused, part)
      next
    }

    prompt <- str_glue(
      if (part == "options") options_prompt else part_prompt,
      from = language_names[[from]],
      to = language_names[[to]],
      fielding = fielding,
      context = part_context,
      part = part_names[[part]],
      text = text
    )

    chat <- chat$clone()
    chat$set_system_prompt(system_prompt)
    chat$set_turns(list()) # every part starts a fresh conversation
    translated[[part]] <- read_reply(chat$chat(prompt, echo = "none"), part)
    if (!is.null(cache)) {
      cache[[key]] <- translated[[part]]
    }
  }

  attr(translated, "reused") <- reused
  translated
}

# An empty cache for translate_item(), for a run or a series of test items
new_cache <- function() {
  new.env(parent = emptyenv())
}

# Translate every pair in the given direction, e.g. "en-nl". context and lookup: see
# pair_context(); cache: see translate_item().
translate_pairs <- function(
  chat,
  pairs,
  direction,
  context,
  lookup,
  system_prompt,
  part_prompt,
  options_prompt,
  cache = NULL
) {
  from <- str_split_1(direction, "-")[1]
  to <- str_split_1(direction, "-")[2]

  results <- list()

  for (pair in pairs) {
    # Which side is translated and which is the reference to compare against
    if (pair$source_language == from && pair$target_language == to) {
      side <- "source"
      input_id <- pair$source_id
      reference_id <- pair$target_id
    } else if (pair$source_language == to && pair$target_language == from) {
      side <- "target"
      input_id <- pair$target_id
      reference_id <- pair$source_id
    } else {
      next
    }
    input <- pair[[side]]
    message(input_id)

    translation <- translate_item(
      chat,
      input,
      from,
      to,
      pair_fielding(pair, to),
      context,
      pair_context(pair, context, side, lookup),
      system_prompt,
      part_prompt,
      options_prompt,
      cache
    )

    n_input <- length(input$options)
    n_answer <- length(translation$options)
    notes <- c(
      if (n_answer != n_input) {
        str_c(
          "Model gave ",
          n_answer,
          " response options; the input has ",
          n_input,
          "."
        )
      },
      # Usually the model answering in the input's language
      map_chr(
        intersect(names(translation), c("stem", "question", "text")),
        \(part) {
          if (translation[[part]] == input[[part]]) {
            str_c(str_to_sentence(part_names[[part]]), " is the same as the input: not translated?")
          } else {
            NA_character_
          }
        }
      ) |>
        discard(is.na),
      if (length(attr(translation, "reused")) > 0) {
        str_c(
          "Reused from an earlier item: ",
          str_c(part_names[attr(translation, "reused")], collapse = ", "),
          "."
        )
      }
    ) |>
      str_c(collapse = " ")

    results[[length(results) + 1]] <- c(
      list(input_id = input_id, reference_id = reference_id, adapted = pair$adapted),
      if (is.null(input$text)) {
        list(
          stem = translation$stem %||% "",
          question = translation$question,
          options = I(translation$options %||% character())
        )
      } else {
        list(text = translation$text)
      },
      list(notes = notes)
    )
  }

  results
}

# Write run.json and translations.json to runs/<run_id>/. part_prompts is the part and
# options prompts as each fielding pair got them (see fielding_prompt()).
save_run <- function(
  results,
  chat,
  direction,
  programs,
  context,
  reuse,
  system_prompt,
  part_prompt,
  options_prompt,
  part_prompts,
  run_id,
  started
) {
  run_dir <- file.path("runs", run_id)
  dir.create(run_dir, recursive = TRUE, showWarnings = FALSE)

  write_json(
    list(
      run_id = run_id,
      date = format(started, "%Y-%m-%d %H:%M"),
      corpus_commit = system("git rev-parse HEAD", intern = TRUE),
      provider = chat$get_provider()@name,
      model = chat$get_model(),
      params = chat$get_model_object()@params,
      api_args = chat$get_model_object()@extra_args,
      direction = direction,
      programs = I(programs),
      context = I(context),
      reuse = reuse,
      system_prompt = system_prompt,
      part_prompt = part_prompt,
      options_prompt = options_prompt,
      part_prompts = part_prompts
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

# A run: translate the pairs of the given programs and save them to runs/<run_id>/. The
# run_id defaults to the start time, direction, context (how it differs from
# default_context: the kinds added, then "no-" and those left out), "reuse" (with reuse)
# and model, e.g. 2026-10-09-1432_nl-en_block_google-gemma-4-e4b.
# context: the kinds of context to give, any of context_kinds. reuse: give a part
# translated before in the run that translation again (see translate_item()).
# part_prompt and options_prompt are templates; see default_part_prompt for their
# placeholders. n takes only the first n pairs, for a quick try. Returns the
# translations.
run_translation <- function(
  chat,
  direction,
  programs = c("ess", "eb", "issp"),
  context = default_context,
  reuse = FALSE,
  system_prompt = default_system_prompt,
  part_prompt = default_part_prompt,
  options_prompt = default_options_prompt,
  run_id = NULL,
  n = NULL
) {
  unknown <- setdiff(context, context_kinds)
  if (length(unknown) > 0) {
    stop("Unknown context: ", str_c(unknown, collapse = ", "))
  }
  context <- intersect(context_kinds, context)
  context_label <- c(
    setdiff(context, default_context),
    str_c("no-", setdiff(default_context, context))
  )
  started <- Sys.time()
  run_id <- run_id %||%
    str_c(
      format(started, "%Y-%m-%d-%H%M"),
      "_",
      direction,
      if (length(context_label) > 0) str_c("_", str_flatten(context_label, "-")) else "",
      if (reuse) "_reuse" else "",
      "_",
      str_replace_all(chat$get_model(), "[^A-Za-z0-9.]+", "-")
    )

  pairs <- read_pairs(programs)
  # Context comes from every pair, also when only the first n are translated
  lookup <- set_names(pairs, map_chr(pairs, pair_key))
  if (!is.null(n)) {
    pairs <- head(pairs, n)
  }

  from <- str_split_1(direction, "-")[1]
  to <- str_split_1(direction, "-")[2]
  part_prompts <- pairs |>
    keep(\(pair) setequal(c(pair$source_language, pair$target_language), c(from, to))) |>
    map(\(pair) {
      list(
        source_survey_id = pair$source_survey_id,
        target_survey_id = pair$target_survey_id,
        part_prompt = fielding_prompt(part_prompt, pair, from, to),
        options_prompt = fielding_prompt(options_prompt, pair, from, to)
      )
    }) |>
    unique()

  results <- translate_pairs(
    chat,
    pairs,
    direction,
    context,
    lookup,
    system_prompt,
    part_prompt,
    options_prompt,
    if (reuse) new_cache()
  )
  run_dir <- save_run(
    results,
    chat,
    direction,
    programs,
    context,
    reuse,
    system_prompt,
    part_prompt,
    options_prompt,
    part_prompts,
    run_id,
    started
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
    model = map_chr(results, \(result) result$question %||% result$text),
    notes = map_chr(results, "notes")
  ) |>
    left_join(references, by = c("reference_id" = "id")) |>
    relocate(reference, .after = model)
}
