# Functions for translating the corpus with a language model: a benchmark run. Every
# pair in corpus/*/pairs.json gets a model translation, in one direction:
#
#   en-nl  translate the English source into Dutch; the fielded Dutch is the reference
#   nl-en  translate the Dutch back into English; the English source is the reference
#
# Where the Dutch is a deliberate adaptation, pairs.json already holds its faithful
# version, so that is what is translated (nl-en) or compared against (en-nl).
#
# An item is translated part by part (unit "part"), each part in its own plain-text
# request: a question's stem (if it has one), then its question, then its instructions
# (if it has any), then its response options (if it has any, all in one request,
# numbered); an intro's text, then its instructions. Each request gives the context
# first, then the part to translate on its own, so the model needs no structured output
# and any chat model can be used. With unit "item", the whole item is one request, each
# part between its own tags (<stem>, <question>, <instructions>, <options>, <intro>),
# and the reply is read back by those tags. Which context a run gives is a setting: by
# default the rest of the item, untranslated, and the parts translated so far; see
# context_kinds.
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
#                      context (the kinds given), reuse, prompts and context headings,
#                      so the run can be reproduced; part_prompts holds the part and
#                      options prompts as each fielding pair got them, filled in but for
#                      the item itself
#   translations.json  one record per pair: input_id (the item translated), reference_id
#                      (the item to compare with), adapted, and the translation as stem,
#                      question, instructions and options (an intro: text and
#                      instructions), the same shape as a pair's source and target, and
#                      replies: the model's replies as they came, by part ("item" for
#                      unit "item"). The prompts aren't saved: they follow from run.json
#                      and the corpus, and the dashboard rebuilds them
#                      (dashboard/src/prompts.ts), so a change to how a prompt is built
#                      here needs the same change there.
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
  time: its stem, its question, its instructions or its response options, with the rest
  of the item given as context. Translate faithfully, so that the item measures the same
  thing in the target language as in the source. Keep the meaning, the tone and the
  response scale; do not add, drop or explain anything, and translate all of it,
  including qualifiers and hedges. Keep the source's capitalization, including the
  first letter and words in capitals for emphasis, and its punctuation, but follow the
  target language's conventions for numbers, currency amounts and quotation marks.
  Translate a unit label as it reads after a number. When translating into English, use
  British spelling and usage.
"
)

# The prompts for each part of an item, filled in by translate_item(): the part prompt
# for a stem, question or intro, and the options prompt for the response options.
# The context goes between <context> tags and the text to translate last, between
# <translate> tags. Placeholders: {from} and {to} (language names), {fielding} (a
# sentence naming the country the translation will be fielded in, and a newline, or
# nothing when it has none; the survey isn't named, so a model translates rather than
# recalls a published version), {context} (see item_context(): the context kinds the run
# gives, each under its heading from default_context_headings, or "(none)"), {part}
# (battery stem, battery item, survey question, survey instructions or survey intro) and
# {text} (the part to translate; response options numbered, one per line: "1. …"). A
# literal brace is written doubled: {{ }}.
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

# For unit "item": the system prompt and the prompt for a whole item. The placeholders
# are those of default_part_prompt but {part}; {text} is the item with each part between
# its own tags (see item_text()), and {context} has only the kinds from the corpus, since
# item and translated are about parts.
default_item_system_prompt <- str_squish(
  "
  You are a professional survey translator. You translate a survey item: its stem, its
  question, its instructions and its response options together. Translate faithfully,
  so that the item measures the same thing in the target language as in the source.
  Keep the meaning, the tone and the response scale; do not add, drop or explain
  anything, and translate all of it, including qualifiers and hedges. Keep the source's capitalization,
  including the first letter and words in capitals for emphasis, and its punctuation,
  but follow the target language's conventions for numbers, currency amounts and
  quotation marks. Translate a unit label as it reads after a number. When translating
  into English, use British spelling and usage.
"
)

default_item_prompt <- "Translate the survey item between the <translate> tags from {from} into {to}. Use what is between the <context> tags only to understand it; don't translate that. Reply with the translation only, each part between the same tags as in the item, and the response options each on its own line after the same number.
{fielding}
<context>
{context}
</context>

<translate>
{text}
</translate>"

units <- c("part", "item")

# The parts of an element, in the order they are translated
part_names <- c(
  stem = "battery stem",
  question = "survey question",
  instructions = "survey instructions",
  options = "response options",
  text = "survey intro",
  # The question of an item with a stem
  battery_item = "battery item"
)

# The tag each part goes between in an item prompt (see item_text())
part_tags <- c(
  stem = "stem",
  question = "question",
  instructions = "instructions",
  options = "options",
  text = "intro"
)

# The kinds of context a run can give with each part, in the order the prompt shows them:
#   preceding     up to 5 elements directly before the item, whatever their block
#   block         the other elements of the item's block, before and after it
#   page          the other elements on the item's page (no fielding has pages yet)
#   memory        the block's elements before the item with their fielded translations;
#                 for nl-en these are the reference, so it inflates scores
#   guidance      the program's translator guidance; only when translating the source,
#                 which it is about and often quotes
#   item          the item's other parts, untranslated
#   translated    the item's parts translated so far
# Everything but item and translated comes from the corpus (see pair_context()), so a
# hand-typed item gets only those two.
context_kinds <- c(
  "preceding", "block", "page", "memory", "guidance", "item", "translated"
)

# What every part-by-part run had before the context became a setting
default_context <- c("item", "translated")

# The heading each kind of context gets in {context}, by kind; block and page have one
# for before the item and one for after it. A section with nothing in it is left out,
# heading and all.
default_context_headings <- list(
  preceding = "Directly before this item in the questionnaire:",
  block_before = "Before this item in its block of questions:",
  block_after = "After this item in its block of questions:",
  page_before = "Before this item on its page:",
  page_after = "After this item on its page:",
  memory = "Earlier items in this block and their translations:",
  guidance = "Translator guidance for this item:",
  item = "The other parts of this survey item, untranslated:",
  translated = "The parts of this survey item translated so far:"
)

# The parts of an element, in order: a question's stem, question, instructions and
# options, or an intro's text and instructions; a part that is empty is left out
element_parts <- function(element) {
  instructions <- if ((element$instructions %||% "") != "") "instructions"
  if (!is.null(element$text)) {
    return(c("text", instructions))
  }
  c(
    if (element$stem != "") "stem",
    "question",
    instructions,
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
# "Instructions: …", "Response options:" with the options as a list below it, and
# "Intro: …"
format_part <- function(value, part) {
  switch(
    part,
    stem = str_c("Stem: ", value),
    question = str_c("Question: ", value),
    instructions = str_c("Instructions: ", value),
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
# context_headings: see default_context_headings.
pair_context <- function(pair, context, side, lookup, context_headings) {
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

  c(
    if ("preceding" %in% context) {
      elements(context_headings$preceding, pair$context$preceding)
    },
    if ("block" %in% context) {
      c(
        elements(context_headings$block_before, pair$context$block$before),
        elements(context_headings$block_after, pair$context$block$after)
      )
    },
    if ("page" %in% context) {
      c(
        elements(context_headings$page_before, page$before),
        elements(context_headings$page_after, page$after)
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
        format_section(heading = context_headings$memory)
    },
    if ("guidance" %in% context && side == "source" && (pair$guidance %||% "") != "") {
      format_section(context_headings$guidance, pair$guidance)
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
# parts, untranslated, and the parts translated so far, each under its own heading (see
# default_context_headings), or "(none)". rest and translated are empty lists when the
# run doesn't give them.
item_context <- function(sections, rest, translated, context_headings) {
  sections <- c(
    sections,
    format_parts(context_headings$item, rest),
    format_parts(context_headings$translated, translated)
  ) |>
    discard(\(section) section == "")
  if (length(sections) == 0) "(none)" else str_c(sections, collapse = "\n\n")
}

# A part of an element as it goes between the <translate> tags: response options
# numbered, one per line
part_text <- function(item, part) {
  if (part == "options") {
    str_c(seq_along(item$options), ". ", unlist(item$options), collapse = "\n")
  } else {
    item[[part]]
  }
}

# The prompt for one part of an element: the part or options prompt filled in with the
# context and the part's text. context, sections and context_headings: see
# translate_item(). translated is the parts translated so far.
build_prompt <- function(
  item,
  part,
  from,
  to,
  fielding,
  context,
  sections,
  translated,
  part_prompt,
  options_prompt,
  context_headings
) {
  # Worked out before str_glue(), which evaluates its arguments in order, so a later
  # one would see `part` and `context` already replaced
  part_context <- item_context(
    sections,
    if ("item" %in% context) item[setdiff(element_parts(item), part)] else list(),
    if ("translated" %in% context) translated else list(),
    context_headings
  )
  text <- part_text(item, part)
  part_name <- if (part == "question" && item$stem != "") {
    part_names[["battery_item"]]
  } else {
    part_names[[part]]
  }

  str_glue(
    if (part == "options") options_prompt else part_prompt,
    from = language_names[[from]],
    to = language_names[[to]],
    fielding = fielding,
    context = part_context,
    part = part_name,
    text = text
  )
}

# Send one part's prompt (see build_prompt()) in a fresh conversation and return the
# reply, read with read_reply()
translate_part <- function(chat, prompt, part, system_prompt) {
  read_reply(send_prompt(chat, prompt, system_prompt), part)
}

# Send a prompt in a fresh conversation and return the reply as it came
send_prompt <- function(chat, prompt, system_prompt) {
  chat <- chat$clone()
  chat$set_system_prompt(system_prompt)
  chat$set_turns(list())
  chat$chat(prompt, echo = "none")
}

# An element as it goes between the <translate> tags of an item prompt: each part between
# its own tags (see part_tags), the response options numbered, one per line
item_text <- function(item) {
  map_chr(element_parts(item), \(part) {
    tag <- part_tags[[part]]
    text <- part_text(item, part)
    if (part == "options") {
      text <- str_c("\n", text, "\n")
    }
    str_c("<", tag, ">", text, "</", tag, ">")
  }) |>
    str_c(collapse = "\n")
}

# The prompt for a whole element: the item prompt filled in with the context and the
# element. sections and context_headings: see translate_item().
build_item_prompt <- function(
  item,
  from,
  to,
  fielding,
  sections,
  item_prompt,
  context_headings
) {
  # Worked out before str_glue(); see build_prompt()
  sections_text <- item_context(sections, list(), list(), context_headings)
  text <- item_text(item)

  str_glue(
    item_prompt,
    from = language_names[[from]],
    to = language_names[[to]],
    fielding = fielding,
    context = sections_text,
    text = text
  )
}

# The parts of a reply to an item prompt, by the tags they are between (see part_tags),
# each read with read_reply(); a part missing from the reply is empty. A part without its
# closing tag runs to the next part's tag or the end of the reply: models tend to leave
# out the last one.
read_item_reply <- function(reply, parts) {
  reply <- str_remove(reply, regex("<think>.*?</think>", dotall = TRUE))
  next_tag <- str_c("(?=<(?:", str_flatten(part_tags, "|"), ")>)")
  map(set_names(parts), \(part) {
    tag <- part_tags[[part]]
    pattern <- regex(
      str_c("<", tag, ">(.*?)(?:</", tag, ">|", next_tag, "|$)"),
      dotall = TRUE
    )
    value <- str_match(reply, pattern)[, 2]
    if (is.na(value)) {
      return(if (part == "options") character() else "")
    }
    read_reply(value, part)
  })
}

# Translate one element in one request (unit "item"). sections and context_headings: see
# translate_item(). Returns the translated parts, like translate_item(), with the reply in
# attribute "replies" as list(item = …).
translate_whole_item <- function(
  chat,
  item,
  from,
  to,
  fielding,
  sections,
  system_prompt,
  item_prompt,
  context_headings
) {
  prompt <- build_item_prompt(
    item,
    from,
    to,
    fielding,
    sections,
    item_prompt,
    context_headings
  )
  reply <- send_prompt(chat, prompt, system_prompt)
  translated <- read_item_reply(reply, element_parts(item))
  attr(translated, "replies") <- list(item = reply)
  translated
}

# Translate one element ({stem, question, options} or {text}) from one language into
# another, part by part. context is the kinds of context to give (see context_kinds), of
# which this uses item and translated; sections are the others, from pair_context().
# context_headings: see default_context_headings. cache is an environment of the
# translations so far, by part and text, to reuse (see new_cache()), or NULL to translate
# every part anew. Returns the translated parts, with the names of the reused ones in
# attribute "reused" and the model's replies as they came, by part, in attribute
# "replies".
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
  context_headings,
  cache = NULL
) {
  parts <- element_parts(item)
  translated <- list()
  reused <- character()
  replies <- list()

  for (part in parts) {
    key <- str_c(part, ":", part_text(item, part))
    if (!is.null(cache) && !is.null(cache[[key]])) {
      translated[[part]] <- cache[[key]]
      reused <- c(reused, part)
      next
    }

    prompt <- build_prompt(
      item,
      part,
      from,
      to,
      fielding,
      context,
      sections,
      translated,
      part_prompt,
      options_prompt,
      context_headings
    )

    replies[[part]] <- send_prompt(chat, prompt, system_prompt)
    translated[[part]] <- read_reply(replies[[part]], part)
    if (!is.null(cache)) {
      cache[[key]] <- translated[[part]]
    }
  }

  attr(translated, "reused") <- reused
  attr(translated, "replies") <- replies
  translated
}

# An empty cache for translate_item(), for a run or a series of test items
new_cache <- function() {
  new.env(parent = emptyenv())
}

# Translate every pair in the given direction, e.g. "en-nl", by unit ("part" or "item").
# context, lookup and context_headings: see pair_context(); cache: see translate_item().
# system_prompt is for the unit; part_prompt and options_prompt are for unit "part",
# item_prompt for unit "item".
translate_pairs <- function(
  chat,
  pairs,
  direction,
  unit,
  context,
  lookup,
  system_prompt,
  part_prompt,
  options_prompt,
  item_prompt,
  context_headings,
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

    sections <- pair_context(pair, context, side, lookup, context_headings)
    translation <- if (unit == "item") {
      translate_whole_item(
        chat,
        input,
        from,
        to,
        pair_fielding(pair, to),
        sections,
        system_prompt,
        item_prompt,
        context_headings
      )
    } else {
      translate_item(
        chat,
        input,
        from,
        to,
        pair_fielding(pair, to),
        context,
        sections,
        system_prompt,
        part_prompt,
        options_prompt,
        context_headings,
        cache
      )
    }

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
      # Empty: with unit "item", a part missing from the reply. The same as the input:
      # usually the model answering in the input's language.
      map_chr(
        intersect(names(translation), c("stem", "question", "instructions", "text")),
        \(part) {
          if (translation[[part]] == "") {
            str_c(str_to_sentence(part_names[[part]]), " is missing from the reply.")
          } else if (translation[[part]] == input[[part]]) {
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
          instructions = translation$instructions %||% "",
          options = I(translation$options %||% character())
        )
      } else {
        list(text = translation$text, instructions = translation$instructions %||% "")
      },
      list(notes = notes, replies = attr(translation, "replies"))
    )
  }

  results
}

# Write run.json and translations.json to runs/<run_id>/. prompts is the system prompt
# and the templates of the unit, as written and as each fielding pair got them (see
# fielding_prompt()).
save_run <- function(
  results,
  chat,
  direction,
  programs,
  unit,
  context,
  reuse,
  prompts,
  context_headings,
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
      unit = unit,
      context = I(context),
      reuse = reuse
    ) |>
      c(prompts, list(context_headings = context_headings)),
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
# unit: "part" (part by part) or "item" (the whole item in one request; adds "_item" to
# the run_id). context: the kinds of context to give, any of context_kinds; with unit
# "item", item and translated don't apply and are left out. reuse: give a part
# translated before in the run that translation again (see translate_item()); unit
# "part" only. system_prompt: by default the unit's. part_prompt and options_prompt
# (unit "part") and item_prompt (unit "item") are templates; see default_part_prompt
# for their placeholders. context_headings: see default_context_headings. n takes only
# the first n pairs, for a quick try. Returns the translations.
run_translation <- function(
  chat,
  direction,
  programs = c("ess", "eb", "issp"),
  unit = "part",
  context = default_context,
  reuse = FALSE,
  system_prompt = NULL,
  part_prompt = default_part_prompt,
  options_prompt = default_options_prompt,
  item_prompt = default_item_prompt,
  context_headings = default_context_headings,
  run_id = NULL,
  n = NULL
) {
  unknown <- setdiff(context, context_kinds)
  if (length(unknown) > 0) {
    stop("Unknown context: ", str_c(unknown, collapse = ", "))
  }
  unit <- match.arg(unit, units)
  if (reuse && unit != "part") {
    stop("reuse is for unit \"part\" only")
  }
  system_prompt <- system_prompt %||%
    if (unit == "item") default_item_system_prompt else default_system_prompt
  # The context kinds that apply to the unit, and what the run_id compares them with
  part_kinds <- c("item", "translated")
  defaults <- default_context
  if (unit == "item") {
    defaults <- setdiff(defaults, part_kinds)
    context <- setdiff(context, part_kinds)
  }
  context <- intersect(context_kinds, context)
  missing <- setdiff(names(default_context_headings), names(context_headings))
  if (length(missing) > 0) {
    stop("No context heading for: ", str_c(missing, collapse = ", "))
  }
  context_label <- c(
    setdiff(context, defaults),
    str_c("no-", setdiff(defaults, context))
  )
  started <- Sys.time()
  run_id <- run_id %||%
    str_c(
      format(started, "%Y-%m-%d-%H%M"),
      "_",
      direction,
      if (length(context_label) > 0) str_c("_", str_flatten(context_label, "-")) else "",
      if (reuse) "_reuse" else "",
      if (unit == "item") "_item" else "",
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
  # The unit's templates as written and as each fielding pair got them
  templates <- if (unit == "item") {
    list(item_prompt = item_prompt)
  } else {
    list(part_prompt = part_prompt, options_prompt = options_prompt)
  }
  fielding_prompts <- pairs |>
    keep(\(pair) setequal(c(pair$source_language, pair$target_language), c(from, to))) |>
    map(\(pair) {
      c(
        list(
          source_survey_id = pair$source_survey_id,
          target_survey_id = pair$target_survey_id
        ),
        map(templates, \(template) fielding_prompt(template, pair, from, to))
      )
    }) |>
    unique()
  prompts <- c(
    list(system_prompt = system_prompt),
    templates,
    set_names(list(fielding_prompts), str_c(unit, "_prompts"))
  )

  results <- translate_pairs(
    chat,
    pairs,
    direction,
    unit,
    context,
    lookup,
    system_prompt,
    part_prompt,
    options_prompt,
    item_prompt,
    context_headings,
    if (reuse) new_cache()
  )
  run_dir <- save_run(
    results,
    chat,
    direction,
    programs,
    unit,
    context,
    reuse,
    prompts,
    context_headings,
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
