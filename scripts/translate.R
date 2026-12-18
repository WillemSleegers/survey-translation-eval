# Functions for translating the corpus with a language model: a benchmark run. Every
# pair of the corpus (see read_pairs()) gets a model translation, in one direction:
#
#   en-nl  translate the English source into Dutch; the fielded Dutch is the reference
#   nl-en  translate the Dutch back into English; the English source is the reference
#
# Where the Dutch is a deliberate adaptation, its pair holds its faithful version, so
# that is what is translated (nl-en) or compared against (en-nl).
#
# An item is translated part by part (unit "part"), each part in its own plain-text
# request: a question's stem (if it has one), then its question, then its instructions
# (if it has any), then its response options (if it has any, all in one request,
# numbered); an intro's text, then its instructions. Each request gives the context
# first, each kind under its heading between its own tags, then the part to translate
# between <translate> tags and the instruction last, so the model needs no structured
# output and any chat model can be used. With unit "item", the whole item is one request,
# each part between its own tags (<stem>, <question>, <instructions>, <options>,
# <intro>), and the reply is read back by those tags. Which context a run gives is a
# setting: by default the item's notes on meaning (guidance), the block's earlier items
# with the run's translations of them (memory), and part by part the rest of the item,
# untranslated, and the parts translated so far; see context_kinds.
#
# The system prompt ends with what the fielding translated into says about itself: its
# respondents' country, register, reading level and glossary (see
# default_fielding_sentences).
#
# Languages are BCP 47 tags (en-GB, nl): a direction gives only the languages, and the
# pair's tags, from the survey's source_language and the brief's target_language, give
# the variety the prompts name, e.g. British English.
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
# run_translation() writes runs/<run_id>.json:
#   the run_id, provider, model, settings (params and api_args), direction, context (the
#   kinds given), reuse, prompts, fielding sentences and context headings, so the run can
#   be reproduced; part_prompts (or item_prompts) holds the system prompt and the
#   templates as each version got them, filled in but for the item itself
#   translations: one record per pair: input_id (the item translated), reference_id (the
#   item to compare with), adapted, and the translation as stem, question, instructions
#   and options (an intro: text and instructions), the same shape as a pair's source and
#   target, and replies: the model's replies as they came, by part ("item" for unit
#   "item"). With checks, retries: by part, the retry prompt and the reply to it, for the
#   parts retried. The other prompts aren't saved: they follow from the run's settings
#   and the corpus, and the dashboard rebuilds them (dashboard/src/prompts.ts), so a
#   change to how a prompt or a pair is built here needs the same change there;
#   scripts/check_prompts.R checks that the two agree.
#
# scripts/score.R scores a run against the references. Report the two directions
# separately: the English is the original, not a translation of the Dutch.

library(tidyverse)
library(jsonlite)
library(ellmer)

# Functions ---------------------------------------------------------------------------

language_names <- c(
  en = "English",
  "en-GB" = "British English",
  nl = "Dutch",
  de = "German",
  fr = "French"
)

# The name of a language tag, e.g. British English for en-GB
language_name <- function(tag) {
  if (tag %in% names(language_names)) language_names[[tag]] else tag
}

# The ISO 639-1 part of a language tag: en of en-GB
language_code <- function(tag) {
  str_extract(tag, "^[^-]+")
}

country_names <- c(NL = "the Netherlands", BE = "Belgium", DE = "Germany", FR = "France")

# How to translate, the same for both units
translation_principles <- str_squish(
  "
  Translate for meaning, not word for word, and restructure a sentence where the target
  language needs it. The translation has to measure the same thing as the source, so
  keep the meaning, the tone, every qualifier and hedge, and the response scale: its
  number of points, its balance and its order. Where a word's closest counterpart means
  something else, choose the word that carries the meaning. Add nothing and leave
  nothing out, except what the glossary asks for. Keep emphasis, such as words in
  capitals. Follow the target language's conventions for numbers, currency amounts and
  quotation marks, and translate a unit label as it reads after a number.
"
)

# The system prompt is a template too, with the placeholders of default_part_prompt but
# {context}, {part} and {text}. {fielding} is what the fielding translated into says about
# itself (see pair_fielding()), or nothing; the survey isn't named, so a model translates
# rather than recalls a published version.
default_system_prompt <- str_c(
  str_squish(
    "
    You are a professional survey translator. You translate a survey item one part at a
    time: its stem, its question, its instructions or its response options, with the rest
    of the item given alongside.
  "
  ),
  " ",
  translation_principles,
  "\n\n{fielding}"
)

# The sentence each fact about the version translated into gets in {fielding}, by field
# of its brief in briefs.json (respondent_country, register, reading level, glossary); a
# fact the brief doesn't have is left out, sentence and all.
# {glossary} is the entries of the glossary whose term occurs in the item, one per line:
# "term: translation" (see item_glossary()).
default_fielding_sentences <- list(
  respondent_country = "The translation will be answered by respondents in {respondent_country}.",
  register = "Address the respondent in the {register} form.",
  reading_level = "Write in plain language, at CEFR level {reading_level}.",
  glossary = str_c(
    str_squish(
      "
      The glossary gives the translation to use for terms and phrases in this item: use
      it wherever the term occurs, including the original in parentheses where the
      glossary gives one, since respondents know some terms, such as the names of
      benefits, institutions and levels of education, by their original names, from
      letters and websites. Where the term is inflected or part of a compound, adapt the
      translation to fit the sentence.
    "
    ),
    "\n\nGlossary:\n{glossary}"
  )
)

# The prompts for each part of an item, filled in by translate_item(): the part prompt
# for a stem, question or intro, and the options prompt for the response options.
# The context goes first, the text to translate between <translate> tags, and the
# instruction last. Placeholders: {from} and {to} (language names), {fielding} (see the
# system prompt), {context} (see item_context(): the context kinds the run gives, each
# under its heading from default_context_headings and between tags named after the kind,
# or nothing), {part} (battery stem, battery item, survey question, survey instructions
# or survey intro) and {text} (the part to translate; response options numbered, one per
# line: "1. …"). A literal brace is written doubled: {{ }}. The filled-in prompt is
# trimmed, so it starts at <translate> when there's no context.
default_part_prompt <- "{context}

<translate>
{text}
</translate>

Translate the {part} between the <translate> tags from {from} into {to}. Use what comes before it to understand it, and to keep the wording consistent with any translations given there. Reply with the translation only."

default_options_prompt <- "{context}

<translate>
{text}
</translate>

Translate the response options between the <translate> tags from {from} into {to}. Use what comes before them to understand them, and to keep the wording consistent with any translations given there. Reply with the translated options only, each on its own line after the same number."

# For unit "item": the system prompt and the prompt for a whole item. The placeholders
# are those of default_part_prompt but {part}; {text} is the item with each part between
# its own tags (see item_text()), and {context} has no item or translated, since those
# are about parts.
default_item_system_prompt <- str_c(
  str_squish(
    "
    You are a professional survey translator. You translate a survey item: its stem, its
    question, its instructions and its response options together.
  "
  ),
  " ",
  translation_principles,
  "\n\n{fielding}"
)

default_item_prompt <- "{context}

<translate>
{text}
</translate>

Translate the survey item between the <translate> tags from {from} into {to}. Use what comes before it to understand the item, and to keep the wording consistent with any translations given there. Reply with the translation only: each part between the same tags as in the item, and each response option on its own line after the same number."

# With checks (see check_part()): what a translation with problems gets told in the same
# conversation, asking for a corrected one. {problems} is the problems found, one per
# line ("- …"), each its message from check_messages, with the placeholders named there
# and {from} and {to}.
default_retry_prompt <- "Your translation has these problems:
{problems}

Reply with the corrected translation only, in the same form as before."

default_check_messages <- list(
  glossary = "Use the glossary's translation of “{term}”: {translation}.",
  language = "Translate everything into {to}; these words are still {from}: {words}.",
  options = "Give {n} response options, one for each in the source, each on its own line after its number.",
  missing = "Give the translation of the {part}.",
  extra_lines = "Give the translation of the {part} only, with nothing after it."
)

# Words common in a language and rare in the others, for the check that a translation has
# none left of the language it's translated from (see check_part())
common_words <- list(
  nl = c(
    "de", "het", "een", "niet", "u", "uw", "wat", "hoe", "zijn", "voor", "ook", "dat",
    "deze", "heeft", "bent", "wordt", "op", "naar", "bij"
  ),
  en = c("the", "and", "you", "your", "what", "how", "with", "which", "would", "this")
)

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
#   memory        the block's elements before the item with the run's translations of
#                 them (items are translated in questionnaire order); an element the run
#                 hasn't translated is left out
#   guidance      the item's notes on meaning (translator_guidance); only when
#                 translating the source, which it is about and often quotes
#   item          the item's other parts, untranslated
#   translated    the item's parts translated so far
# Everything but memory, item and translated comes from the corpus (see pair_context()),
# so a hand-typed item gets only those.
context_kinds <- c(
  "preceding", "block", "page", "memory", "guidance", "item", "translated"
)

default_context <- c("guidance", "memory", "item", "translated")

# The heading each kind of context gets in {context}, by kind; block and page have one
# for before the item and one for after it. Each section's text goes between tags named
# after the kind (<block_before>, <memory>, …) below its heading. A section with nothing
# in it is left out, heading, tags and all.
default_context_headings <- list(
  preceding = "Directly before this item in the questionnaire:",
  block_before = "Before this item in its block of questions:",
  block_after = "After this item in its block of questions:",
  page_before = "Before this item on its page:",
  page_after = "After this item on its page:",
  memory = "Earlier items in this block and their translations:",
  guidance = "Notes on the meaning of this item:",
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

# The {fielding} text for a pair translated into `to`: what the fielding translated into
# says about itself, each fact in its sentence from fielding_sentences (see
# default_fielding_sentences), the glossary as a paragraph of its own; nothing when it
# says nothing. The fielding translated into is the target when translating the source,
# and otherwise the source, which has none of these. With an element, the glossary has
# only the entries whose term occurs in it (see item_glossary()); without, all of them.
pair_fielding <- function(pair, to, fielding_sentences, element = NULL) {
  if (pair$target_language != to) {
    return("")
  }
  respondent_country <- pair$respondent_country %||% ""
  glossary <- pair$glossary %||% list()
  if (!is.null(element)) {
    glossary <- item_glossary(glossary, element_text(element))
  }
  values <- list(
    respondent_country = if (respondent_country %in% names(country_names)) {
      country_names[[respondent_country]]
    } else {
      respondent_country
    },
    register = pair$register %||% "",
    reading_level = pair$reading_level %||% "",
    glossary = map_chr(glossary, \(entry) {
      str_c(entry$term, ": ", entry$translation)
    }) |>
      str_c(collapse = "\n")
  )
  values <- discard(values, \(value) length(value) == 0 || value == "")
  sentences <- map_chr(names(values), \(name) {
    str_glue(fielding_sentences[[name]], .envir = list2env(values[name], parent = emptyenv()))
  }) |>
    set_names(names(values))
  c(
    str_c(sentences[setdiff(names(sentences), "glossary")], collapse = " "),
    sentences["glossary"]
  ) |>
    discard(\(text) is.na(text) || text == "") |>
    str_c(collapse = "\n\n")
}

# A system prompt as a pair gets it: filled in with the languages and the fielding, see
# pair_fielding()
fill_system_prompt <- function(system_prompt, from, to, fielding) {
  str_glue(
    system_prompt,
    from = language_name(from),
    to = language_name(to),
    fielding = fielding
  ) |>
    str_trim()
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

# Where pairs are looked up by context: the version translated into and the source_id
pair_key <- function(pair, source_id = pair$source_id) {
  str_c(pair$version_id, ":", source_id)
}

# A heading with elements (or other texts) below it between tags, apart; nothing when
# there are none
format_section <- function(heading, tag, texts) {
  if (length(texts) == 0) {
    return(character())
  }
  str_c(heading, "\n<", tag, ">\n", str_c(texts, collapse = "\n\n"), "\n</", tag, ">")
}

# The context sections for a pair, of the kinds in context (see context_kinds), on the
# side translated from (side is "source" or "target"): a character vector, empty when
# there are none. lookup holds every pair by pair_key(). memory holds the run's
# translations so far by pair_key() (see translate_pairs()), or is NULL.
# context_headings: see default_context_headings.
pair_context <- function(pair, context, side, lookup, context_headings, memory = NULL) {
  other <- setdiff(c("source", "target"), side)
  pairs <- function(ids) {
    map(ids, \(id) lookup[[pair_key(pair, id)]]) |>
      discard(is.null)
  }
  elements <- function(heading, tag, ids) {
    pairs(ids) |>
      map_chr(\(context_pair) format_element(context_pair[[side]])) |>
      format_section(heading = heading, tag = tag)
  }
  page <- pair$context[[str_c(side, "_page")]]
  language <- function(side) {
    language_name(pair[[str_c(side, "_language")]])
  }

  c(
    if ("preceding" %in% context) {
      elements(context_headings$preceding, "preceding", pair$context$preceding)
    },
    if ("block" %in% context) {
      c(
        elements(context_headings$block_before, "block_before", pair$context$block$before),
        elements(context_headings$block_after, "block_after", pair$context$block$after)
      )
    },
    if ("page" %in% context) {
      c(
        elements(context_headings$page_before, "page_before", page$before),
        elements(context_headings$page_after, "page_after", page$after)
      )
    },
    if ("memory" %in% context) {
      pairs(pair$context$block$before) |>
        keep(\(context_pair) !is.null(memory[[pair_key(context_pair)]])) |>
        map_chr(\(context_pair) {
          str_c(
            language(side), ":\n", format_element(context_pair[[side]]), "\n\n",
            language(other), ":\n", format_element(memory[[pair_key(context_pair)]])
          )
        }) |>
        format_section(heading = context_headings$memory, tag = "memory")
    },
    if ("guidance" %in% context && side == "source" && (pair$guidance %||% "") != "") {
      format_section(context_headings$guidance, "guidance", pair$guidance)
    }
  )
}

# A part, options or item prompt as a pair's fielding gets it: filled in but for the item
# itself, so {context}, {part} and {text} stay placeholders. fielding: see
# pair_fielding().
fielding_prompt <- function(prompt, from, to, fielding) {
  str_glue(
    prompt,
    from = language_name(from),
    to = language_name(to),
    fielding = fielding,
    context = "{context}",
    part = "{part}",
    text = "{text}"
  ) |>
    as.character()
}

# How many earlier elements a pair's context$preceding lists
preceding_count <- 5

# Fill the [placeholders] of a text from fills (a placeholder without a fill stays),
# capitalising a fill that starts a sentence
fill_placeholders <- function(text, fills) {
  matches <- str_locate_all(text, "\\[[^\\]]+\\]")[[1]]
  # From the last, so the positions of the earlier ones stay
  for (i in rev(seq_len(nrow(matches)))) {
    placeholder <- str_sub(text, matches[i, 1], matches[i, 2])
    value <- fills[[placeholder]] %||% placeholder
    before <- str_sub(text, 1, matches[i, 1] - 1)
    if (str_trim(before) == "" || str_detect(before, "[.?!…]\\s+$")) {
      value <- str_c(str_to_upper(str_sub(value, 1, 1)), str_sub(value, 2))
    }
    str_sub(text, matches[i, 1], matches[i, 2]) <- value
  }
  text
}

# One side of a pair: a question's stem, question and options, or an intro's text, then
# instructions and page, from an element or translation of survey.json; placeholders
# filled where fills are given
pair_side <- function(record, kind, fills = NULL) {
  f <- if (is.null(fills)) identity else \(text) fill_placeholders(text, fills)
  side <- if (kind == "intro") {
    list(text = f(record$text))
  } else {
    list(
      stem = f(record$stem %||% ""),
      question = f(record$question_text),
      options = map(record$response_options, f)
    )
  }
  c(side, list(instructions = f(record$instructions %||% ""), page = record$page %||% ""))
}

# The ids around position i that share i's value of within (none when it is ""), before
# and after it
before_after <- function(ids, i, within) {
  if (within[[i]] == "") {
    return(list(before = list(), after = list()))
  }
  same <- setdiff(which(within == within[[i]]), i)
  list(before = as.list(ids[same[same < i]]), after = as.list(ids[same[same > i]]))
}

# All pairs of the given programs: for each element of corpus/<program>/survey.json and
# each of its translations, the two side by side (see pair_side()), the source with its
# placeholders filled from the brief of the translation's language (briefs.json), the
# translation as its faithful version where it was adapted. Each pair has its version's
# survey_id, version_id (survey and language), languages and brief, and its context: the
# source_ids of the other pairs of its version in its block (block$before, block$after),
# the preceding_count before it (preceding) and on its page (source_page, target_page).
read_pairs <- function(programs) {
  map(programs, \(program) {
    survey <- read_json(file.path("corpus", program, "survey.json"))
    briefs_file <- file.path("corpus", program, "briefs.json")
    briefs <- if (file.exists(briefs_file)) read_json(briefs_file) else list()
    elements <- survey$blocks |>
      map(\(block) map(block$items, \(item) list(block = block, item = item))) |>
      list_flatten()
    languages <- elements |>
      map(\(e) map_chr(e$item$translations, "language")) |>
      unlist() |>
      unique()

    map(languages, \(language) {
      brief <- detect(briefs, \(b) language_code(b$target_language) == language) %||% list()
      fills <- brief$placeholders %||% list()
      pairs <- elements |>
        map(\(e) {
          item <- e$item
          translation <- detect(item$translations, \(t) t$language == language)
          if (is.null(translation)) {
            return(NULL)
          }
          target <- translation
          target[names(translation$faithful)] <- translation$faithful
          list(
            source_id = item$item_id,
            target_id = translation$item_id,
            kind = item$kind,
            block = e$block$block_id,
            block_title = e$block$title,
            topic = item$topic %||% "",
            adapted = isTRUE(translation$adapted),
            guidance = fill_placeholders(item$translator_guidance %||% "", fills),
            source = pair_side(item, item$kind, fills),
            target = pair_side(target, item$kind)
          )
        }) |>
        compact()
      ids <- map_chr(pairs, "source_id")
      within <- \(f) map_chr(pairs, f)
      group <- list(
        survey_id = survey$survey_id,
        version_id = str_c(survey$survey_id, "_", language),
        source_language = survey$source_language,
        target_language = brief$target_language %||% language,
        respondent_country = brief$respondent_country %||% "",
        register = brief$register %||% "",
        reading_level = brief$reading_level %||% "",
        glossary = brief$glossary %||% list()
      )
      imap(pairs, \(pair, i) {
        pair$context <- list(
          block = before_after(ids, i, within("block")),
          preceding = as.list(tail(ids[seq_len(i - 1)], preceding_count)),
          source_page = before_after(ids, i, within(\(p) p$source$page)),
          target_page = before_after(ids, i, within(\(p) p$target$page))
        )
        c(pair, group, program = program)
      })
    })
  }) |>
    list_flatten() |>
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

# Parts as the prompt lists them, under a heading between tags; nothing when there are
# none
format_parts <- function(heading, tag, parts) {
  if (length(parts) == 0) {
    return("")
  }
  str_c(
    heading, "\n<", tag, ">\n",
    str_c(map2_chr(parts, names(parts), format_part), collapse = "\n"),
    "\n</", tag, ">"
  )
}

# The {context} text: the sections from pair_context(), the item's other parts,
# untranslated, and the parts translated so far, each under its own heading (see
# default_context_headings) between its own tags, or nothing. rest and translated are
# empty lists when the run doesn't give them.
item_context <- function(sections, rest, translated, context_headings) {
  c(
    sections,
    format_parts(context_headings$item, "item", rest),
    format_parts(context_headings$translated, "translated", translated)
  ) |>
    discard(\(section) section == "") |>
    str_c(collapse = "\n\n")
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
    from = language_name(from),
    to = language_name(to),
    fielding = fielding,
    context = part_context,
    part = part_name,
    text = text
  ) |>
    str_trim()
}

# Send one part's prompt (see build_prompt()) in a fresh conversation and return the
# reply, read with read_reply()
translate_part <- function(chat, prompt, part, system_prompt) {
  read_reply(send_prompt(chat, prompt, system_prompt), part)
}

# A fresh conversation with the system prompt
new_conversation <- function(chat, system_prompt) {
  chat <- chat$clone()
  chat$set_system_prompt(system_prompt)
  chat$set_turns(list())
  chat
}

# Send a prompt in a fresh conversation and return the reply as it came, as a string
# (ellmer 0.5 returns an ellmer_output object, which write_json() can't save)
send_prompt <- function(chat, prompt, system_prompt) {
  new_conversation(chat, system_prompt)$chat(prompt, echo = "none") |>
    as.character()
}

# The glossary a pair translated into `to` uses: the target fielding's when translating
# into the target (see pair_fielding()), only the entries whose term occurs in the
# element (see item_glossary()), otherwise none
pair_glossary <- function(pair, to, element) {
  if (pair$target_language == to) {
    item_glossary(pair$glossary %||% list(), element_text(element))
  } else {
    list()
  }
}

# A glossary term as a pattern, case aside: as a word of its own or before a hyphen
# ("WAO-uitkering"), and a term of six letters or more also at the start of a compound
# ("bijstandsuitkering"), so a short one like "wo" doesn't match "woont"
term_pattern <- function(term) {
  after <- if (str_length(term) >= 6) "" else "(?!\\p{L})"
  regex(str_c("(?<!\\p{L})", str_escape(term), after), ignore_case = TRUE)
}

# Whether a glossary term occurs in a text (see term_pattern())
term_in <- function(text, term) {
  str_detect(text, term_pattern(term))
}

# The glossary entries whose term occurs in a text, in the glossary's order. The longest
# terms are matched first and taken out of the text, so a term that occurs only within a
# longer one ("WIA" in "WIA- of WAO-uitkering") is left out: the longer one's translation
# covers it.
item_glossary <- function(glossary, text) {
  terms <- map_chr(glossary, "term")
  found <- logical(length(glossary))
  for (i in order(-str_length(terms))) {
    if (term_in(text, terms[[i]])) {
      found[[i]] <- TRUE
      text <- str_replace_all(text, term_pattern(terms[[i]]), " ")
    }
  }
  glossary[found]
}

# The text of an element's parts, one per line, for finding glossary terms in it
element_text <- function(element) {
  str_c(unlist(element[element_parts(element)]), collapse = "\n")
}

# Whether a text has a glossary translation, case aside: its words, and the original in
# parentheses where it has one, which may share its parentheses with another ("Disability
# benefit (WIA or WAO)")
has_translation <- function(text, translation) {
  words <- str_remove(translation, "\\s*\\([^)]*\\)$")
  original <- str_match(translation, "\\(([^)]*)\\)$")[, 2]
  str_detect(text, fixed(words, ignore_case = TRUE)) &&
    (is.na(original) || str_detect(text, fixed(original, ignore_case = TRUE)))
}

# The problems with the translation of a part (see element_parts()), each its message
# from check_messages (see default_check_messages): the part missing, response options
# missing or added, lines added, a glossary term in the source without its translation,
# or common words of the language translated from (see common_words) outside
# parentheses. glossary: see pair_glossary().
check_part <- function(input, output, part, from, to, glossary, check_messages) {
  # The values evaluated first and given as an environment, since str_glue() would
  # evaluate arguments passed on through ... where they don't exist
  message_for <- function(kind, ...) {
    values <- c(list(...), from = language_name(from), to = language_name(to))
    str_glue(check_messages[[kind]], .envir = list2env(values, parent = emptyenv())) |>
      as.character()
  }
  input_text <- str_c(unlist(input), collapse = "\n")
  output_text <- str_c(unlist(output), collapse = "\n")
  if (output_text == "") {
    return(message_for("missing", part = part_names[[part]]))
  }
  left <- str_extract_all(str_remove_all(output_text, "\\([^)]*\\)"), "\\p{L}+")[[1]] |>
    str_to_lower() |>
    intersect(common_words[[language_code(from)]] %||% character())

  c(
    if (part == "options" && length(output) != length(input)) {
      message_for("options", n = length(input))
    },
    if (part != "options" && str_count(output_text, "\n") > str_count(input_text, "\n")) {
      message_for("extra_lines", part = part_names[[part]])
    },
    glossary |>
      keep(\(entry) {
        term_in(input_text, entry$term) && !has_translation(output_text, entry$translation)
      }) |>
      map_chr(\(entry) {
        message_for("glossary", term = entry$term, translation = entry$translation)
      }),
    if (length(left) > 0) {
      message_for("language", words = str_c(left, collapse = ", "))
    }
  )
}

# The problems with the translation of a whole element, part by part (see check_part())
check_element <- function(item, translated, from, to, glossary, check_messages) {
  map(element_parts(item), \(part) {
    check_part(
      if (part == "options") unlist(item$options) else item[[part]],
      translated[[part]] %||% "",
      part,
      from,
      to,
      glossary,
      check_messages
    )
  }) |>
    unlist() |>
    as.character()
}

# Send a prompt in a fresh conversation and read the reply with read(). With checks
# (list(glossary, check_messages, retry_prompt), see translate_pairs()), check() lists the
# translation's problems, and when it has any, the retry prompt asks for a corrected
# translation in the same conversation; the one with fewer problems is kept, the retry's
# when they tie. Returns list(translation, reply, retry, problems): retry is NULL or
# list(prompt, reply), problems those left.
translate_checked <- function(chat, prompt, system_prompt, read, check, checks = NULL) {
  conversation <- new_conversation(chat, system_prompt)
  reply <- conversation$chat(prompt, echo = "none") |>
    as.character()
  translation <- read(reply)
  problems <- if (is.null(checks)) character() else check(translation)
  retry <- NULL
  if (length(problems) > 0) {
    # Worked out before str_glue(); see build_prompt()
    listed <- str_c("- ", problems, collapse = "\n")
    retry_prompt <- str_glue(checks$retry_prompt, problems = listed) |>
      as.character()
    retry_reply <- conversation$chat(retry_prompt, echo = "none") |>
      as.character()
    retry <- list(prompt = retry_prompt, reply = retry_reply)
    retried <- read(retry_reply)
    retried_problems <- check(retried)
    if (length(retried_problems) <= length(problems)) {
      translation <- retried
      problems <- retried_problems
    }
  }
  list(translation = translation, reply = reply, retry = retry, problems = problems)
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
    from = language_name(from),
    to = language_name(to),
    fielding = fielding,
    context = sections_text,
    text = text
  ) |>
    str_trim()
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

# Translate one element in one request (unit "item"). sections, context_headings and
# checks: see translate_item(). Returns the translated parts, like translate_item(), with
# the reply in attribute "replies" as list(item = …), and the retry and the problems left
# in attributes "retries" and "problems" (see translate_checked()).
translate_whole_item <- function(
  chat,
  item,
  from,
  to,
  fielding,
  sections,
  system_prompt,
  item_prompt,
  context_headings,
  checks = NULL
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
  result <- translate_checked(
    chat,
    prompt,
    system_prompt,
    \(reply) read_item_reply(reply, element_parts(item)),
    \(translated) {
      check_element(item, translated, from, to, checks$glossary, checks$check_messages)
    },
    checks
  )
  translated <- result$translation
  attr(translated, "replies") <- list(item = result$reply)
  attr(translated, "retries") <- compact(list(item = result$retry))
  attr(translated, "problems") <- result$problems
  translated
}

# Translate one element ({stem, question, options} or {text}) from one language into
# another, part by part. context is the kinds of context to give (see context_kinds), of
# which this uses item and translated; sections are the others, from pair_context().
# context_headings: see default_context_headings. cache is an environment of the
# translations so far, by part and text, to reuse (see new_cache()), or NULL to translate
# every part anew. checks: see translate_checked(), or NULL for none. Returns the
# translated parts, with the names of the reused ones in attribute "reused", the model's
# replies as they came, by part, in attribute "replies", and with checks the retries by
# part and the problems left in attributes "retries" and "problems".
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
  cache = NULL,
  checks = NULL
) {
  parts <- element_parts(item)
  translated <- list()
  reused <- character()
  replies <- list()
  retries <- list()
  problems <- character()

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

    input <- if (part == "options") unlist(item$options) else item[[part]]
    result <- translate_checked(
      chat,
      prompt,
      system_prompt,
      \(reply) read_reply(reply, part),
      \(output) {
        check_part(input, output, part, from, to, checks$glossary, checks$check_messages)
      },
      checks
    )
    replies[[part]] <- result$reply
    retries[[part]] <- result$retry
    problems <- c(problems, result$problems)
    translated[[part]] <- result$translation
    if (!is.null(cache)) {
      cache[[key]] <- translated[[part]]
    }
  }

  attr(translated, "reused") <- reused
  attr(translated, "replies") <- replies
  attr(translated, "retries") <- retries
  attr(translated, "problems") <- problems
  translated
}

# An empty cache for translate_item(), or memory for translate_pairs(), for a run or a
# series of test items
new_cache <- function() {
  new.env(parent = emptyenv())
}

# The translated element as memory keeps it (see translate_pairs()), in the shape of the
# input: stem, question, instructions and options, or text and instructions
translated_element <- function(translation, input) {
  if (is.null(input$text)) {
    list(
      stem = translation$stem %||% "",
      question = translation$question %||% "",
      instructions = translation$instructions %||% "",
      options = translation$options %||% character()
    )
  } else {
    list(text = translation$text %||% "", instructions = translation$instructions %||% "")
  }
}

# Translate every pair in the given direction, e.g. "en-nl", by unit ("part" or "item").
# context, lookup and context_headings: see pair_context(); cache: see translate_item().
# system_prompt is for the unit, a template filled in per pair (see fill_system_prompt());
# part_prompt and options_prompt are for unit "part", item_prompt for unit "item".
# fielding_sentences: see default_fielding_sentences. memory keeps each translation by
# pair_key(), for the memory context of later items (see new_cache()). checks is NULL, or
# list(check_messages, retry_prompt) to check every translation and retry one with
# problems (see translate_checked()), with each pair's glossary.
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
  fielding_sentences,
  cache = NULL,
  memory = new_cache(),
  checks = NULL
) {
  codes <- str_split_1(direction, "-")

  results <- list()

  for (pair in pairs) {
    # Which side is translated and which is the reference to compare against
    languages <- language_code(c(pair$source_language, pair$target_language))
    if (identical(languages, codes)) {
      side <- "source"
      input_id <- pair$source_id
      reference_id <- pair$target_id
    } else if (identical(languages, rev(codes))) {
      side <- "target"
      input_id <- pair$target_id
      reference_id <- pair$source_id
    } else {
      next
    }
    # The languages as the pair tags them
    other <- setdiff(c("source", "target"), side)
    from <- pair[[str_c(side, "_language")]]
    to <- pair[[str_c(other, "_language")]]
    input <- pair[[side]]
    message(input_id)

    sections <- pair_context(pair, context, side, lookup, context_headings, memory)
    fielding <- pair_fielding(pair, to, fielding_sentences, input)
    pair_system_prompt <- fill_system_prompt(system_prompt, from, to, fielding)
    pair_checks <- if (!is.null(checks)) {
      c(checks, list(glossary = pair_glossary(pair, to, input)))
    }
    translation <- if (unit == "item") {
      translate_whole_item(
        chat,
        input,
        from,
        to,
        fielding,
        sections,
        pair_system_prompt,
        item_prompt,
        context_headings,
        pair_checks
      )
    } else {
      translate_item(
        chat,
        input,
        from,
        to,
        fielding,
        context,
        sections,
        pair_system_prompt,
        part_prompt,
        options_prompt,
        context_headings,
        cache,
        pair_checks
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
      },
      if (length(attr(translation, "retries")) > 0) {
        str_c("Retried: ", str_c(names(attr(translation, "retries")), collapse = ", "), ".")
      },
      if (length(attr(translation, "problems")) > 0) {
        str_c("Checks failed: ", str_c(attr(translation, "problems"), collapse = " "))
      }
    ) |>
      str_c(collapse = " ")

    element <- translated_element(translation, input)
    memory[[pair_key(pair)]] <- element
    if (!is.null(element$options)) {
      element$options <- I(element$options)
    }
    results[[length(results) + 1]] <- c(
      list(input_id = input_id, reference_id = reference_id, adapted = pair$adapted),
      element,
      list(
        notes = notes,
        system_prompt = pair_system_prompt,
        replies = attr(translation, "replies")
      ),
      if (length(attr(translation, "retries")) > 0) {
        list(retries = attr(translation, "retries"))
      }
    )
  }

  results
}

# Stands in for an ellmer chat object, with the methods translate.R calls:
# respond(prompt, system_prompt) gives the reply, and the run records the provider, the
# model and no params
stand_in_chat <- function(provider, model, respond) {
  settings <- S7::new_class(
    "stand_in_settings",
    properties = list(
      name = S7::class_character,
      params = S7::class_list,
      extra_args = S7::class_list
    )
  )(name = provider, params = list(), extra_args = list())
  chat <- new.env()
  chat$system_prompt <- ""
  chat$clone <- function() chat
  chat$set_system_prompt <- function(value) chat$system_prompt <- value
  chat$set_turns <- function(value) invisible(chat)
  chat$chat <- function(prompt, echo = "none") respond(prompt, chat$system_prompt)
  chat$get_model <- function() model
  chat$get_provider <- function() settings
  chat$get_model_object <- function() settings
  chat
}

# Write the run, its settings and translations, to <dir>/<run_id>.json. prompts is the
# system prompt and the templates of the unit, as written and as each version got them
# (see fill_system_prompt() and fielding_prompt()).
save_run <- function(
  results,
  chat,
  direction,
  programs,
  unit,
  context,
  reuse,
  checks,
  prompts,
  fielding_sentences,
  context_headings,
  run_id,
  started,
  dir
) {
  run_file <- file.path(dir, str_c(run_id, ".json"))
  dir.create(dir, showWarnings = FALSE)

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
      reuse = reuse,
      checks = !is.null(checks)
    ) |>
      c(
        prompts,
        list(fielding_sentences = fielding_sentences, context_headings = context_headings),
        checks,
        list(translations = results)
      ),
    run_file,
    auto_unbox = TRUE,
    pretty = TRUE
  )

  invisible(run_file)
}

# A run: translate the pairs of the given programs and save them to runs/<run_id>.json.
# The run_id defaults to the start time, direction, context (how it differs from
# default_context: the kinds added, then "no-" and those left out), "reuse" (with reuse)
# and model, e.g. 2026-10-09-1432_nl-en_block_google-gemma-4-e4b.
# unit: "part" (part by part) or "item" (the whole item in one request; adds "_item" to
# the run_id). context: the kinds of context to give, any of context_kinds; with unit
# "item", item and translated don't apply and are left out. reuse: give a part
# translated before in the run that translation again (see translate_item()); unit
# "part" only. system_prompt: by default the unit's. It and part_prompt and
# options_prompt (unit "part") and item_prompt (unit "item") are templates; see
# default_part_prompt for their placeholders. fielding_sentences: see
# default_fielding_sentences. context_headings: see default_context_headings. checks:
# check every translation and, when it has problems, ask once for a corrected one (see
# translate_checked(); adds "_checks" to the run_id), with check_messages and
# retry_prompt (see default_retry_prompt). n takes only the first n pairs, for a quick
# try. dir: where the run is saved. Returns the translations.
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
  fielding_sentences = default_fielding_sentences,
  context_headings = default_context_headings,
  checks = FALSE,
  check_messages = default_check_messages,
  retry_prompt = default_retry_prompt,
  run_id = NULL,
  n = NULL,
  dir = "runs"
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
  missing <- setdiff(names(default_fielding_sentences), names(fielding_sentences))
  if (length(missing) > 0) {
    stop("No fielding sentence for: ", str_c(missing, collapse = ", "))
  }
  missing <- setdiff(names(default_check_messages), names(check_messages))
  if (length(missing) > 0) {
    stop("No check message for: ", str_c(missing, collapse = ", "))
  }
  checks <- if (checks) list(check_messages = check_messages, retry_prompt = retry_prompt)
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
      if (!is.null(checks)) "_checks" else "",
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

  codes <- str_split_1(direction, "-")
  # The system prompt and the unit's templates as written and as each version got
  # them, with the whole glossary; each item's system prompt, with only its glossary
  # entries, is saved with its translation
  templates <- if (unit == "item") {
    list(item_prompt = item_prompt)
  } else {
    list(part_prompt = part_prompt, options_prompt = options_prompt)
  }
  fielding_prompts <- pairs |>
    keep(\(pair) {
      setequal(language_code(c(pair$source_language, pair$target_language)), codes)
    }) |>
    map(\(pair) {
      # The languages as the pair tags them
      tags <- c(pair$source_language, pair$target_language)
      if (language_code(tags[1]) != codes[1]) {
        tags <- rev(tags)
      }
      from <- tags[1]
      to <- tags[2]
      fielding <- pair_fielding(pair, to, fielding_sentences)
      c(
        list(
          survey_id = pair$survey_id,
          version_id = pair$version_id,
          system_prompt = fill_system_prompt(system_prompt, from, to, fielding)
        ),
        map(templates, \(template) fielding_prompt(template, from, to, fielding))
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
    fielding_sentences,
    if (reuse) new_cache(),
    checks = checks
  )
  run_file <- save_run(
    results,
    chat,
    direction,
    programs,
    unit,
    context,
    reuse,
    checks,
    prompts,
    fielding_sentences,
    context_headings,
    run_id,
    started,
    dir
  )
  message("Saved to ", run_file)

  invisible(results)
}

# The model's question, or an intro's text, next to the reference's, to read through
compare_translations <- function(results, programs = c("ess", "eb", "issp")) {
  references <- read_pairs(programs) |>
    map(\(pair) {
      tibble(
        id = c(pair$source_id, pair$target_id),
        reference = c(
          pair$source$question %||% pair$source$text,
          pair$target$question %||% pair$target$text
        )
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
