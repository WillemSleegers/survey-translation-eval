# Translate a few items with a model, to try out a prompt on the items that go wrong in a
# run. Each part or whole item gets the same prompts and context as in a run (see
# scripts/translate.R). Run from the repo root: the settings and functions first, then
# any item on its own.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

# Unit "part"
system_prompt <- default_system_prompt
part_prompt <- default_part_prompt
options_prompt <- default_options_prompt
# Unit "item"
item_system_prompt <- default_item_system_prompt
item_prompt <- default_item_prompt
# The kinds of context to give; for a whole item, item and translated don't apply
context <- default_context
# The sentence each fact about the fielding translated into gets in the system prompt
fielding_sentences <- default_fielding_sentences
# The heading of each kind of context in the prompt, by kind
context_headings <- default_context_headings
# TRUE: check each translation and, when it fails, ask once for a corrected one (see
# translate_checked() in scripts/translate.R)
checks <- FALSE
check_messages <- default_check_messages
retry_prompt <- default_retry_prompt

# Any ellmer chat object; see models_lmstudio() for the models you have.
# reasoning_effort "none" turns thinking off (see scripts/run_translation.R).
chat <- chat_lmstudio(
  model = "google/gemma-4-12b",
  params = params(temperature = 0),
  api_args = list(reasoning_effort = "none")
)

pairs <- read_pairs(c("eb", "own"))
lookup <- set_names(pairs, map_chr(pairs, pair_key))
# The whole items translated so far, for the memory context, as in a run: test a
# battery's items in order to see it. Start over with memory <- new_cache().
memory <- new_cache()

# An item from the corpus (an item_id, e.g. "eb1002_qa2_1_nl") with its pair, the side
# it's on, and the languages it's translated from and into: the other language of its
# pair
item_pair <- function(item_id) {
  pair <- detect(pairs, \(pair) item_id %in% c(pair$source_id, pair$target_id))
  if (is.null(pair)) {
    stop("No item ", item_id, " in the corpus")
  }
  side <- if (item_id == pair$source_id) "source" else "target"
  other <- setdiff(c("source", "target"), side)
  list(
    pair = pair,
    side = side,
    from = pair[[str_c(side, "_language")]],
    to = pair[[str_c(other, "_language")]]
  )
}

# The prompt an item's part ("stem", "question" or "options"), or the whole item
# ("item"), gets, with its pair's fielding and the context. translated: the parts
# translated before it, e.g. list(stem = "What are your expectations …"), which a run
# takes from the model's replies.
prompt_for <- function(item_id, part, translated = list()) {
  x <- item_pair(item_id)
  kinds <- if (part == "item") setdiff(context, c("item", "translated")) else context
  sections <- pair_context(x$pair, kinds, x$side, lookup, context_headings, memory)
  fielding <- pair_fielding(x$pair, x$to, fielding_sentences, x$pair[[x$side]])
  if (part == "item") {
    build_item_prompt(
      x$pair[[x$side]],
      x$from,
      x$to,
      fielding,
      sections,
      item_prompt,
      context_headings
    )
  } else {
    build_prompt(
      x$pair[[x$side]],
      part,
      x$from,
      x$to,
      fielding,
      kinds,
      sections,
      translated,
      part_prompt,
      options_prompt,
      context_headings
    )
  }
}

# The system prompt for a part or the whole item, filled in for its fielding
system_prompt_for <- function(item_id, part) {
  x <- item_pair(item_id)
  fill_system_prompt(
    if (part == "item") item_system_prompt else system_prompt,
    x$from,
    x$to,
    pair_fielding(x$pair, x$to, fielding_sentences, x$pair[[x$side]])
  )
}

# Print the system prompt and the prompt, without sending anything to the model
show_prompt <- function(item_id, part, translated = list()) {
  cat(
    system_prompt_for(item_id, part),
    "\n\n",
    prompt_for(item_id, part, translated),
    "\n",
    sep = ""
  )
}

# Send the prompt to the model and print its reply as it came: for a whole item with its
# tags. With checks, a reply with problems is followed by the retry prompt and the reply
# to it, and the problems left. A whole item's translation goes into memory.
test_part <- function(item_id, part, translated = list()) {
  x <- item_pair(item_id)
  input <- x$pair[[x$side]]
  result <- translate_checked(
    chat,
    prompt_for(item_id, part, translated),
    system_prompt_for(item_id, part),
    \(reply) {
      if (part == "item") read_item_reply(reply, element_parts(input)) else read_reply(reply, part)
    },
    \(output) {
      glossary <- pair_glossary(x$pair, x$to, input)
      if (part == "item") {
        check_element(input, output, x$from, x$to, glossary, check_messages)
      } else {
        part_input <- if (part == "options") unlist(input$options) else input[[part]]
        check_part(part_input, output, part, x$from, x$to, glossary, check_messages)
      }
    },
    if (checks) list(check_messages = check_messages, retry_prompt = retry_prompt)
  )
  if (part == "item") {
    memory[[pair_key(x$pair)]] <- translated_element(result$translation, input)
  }
  cat(result$reply, sep = "\n")
  if (!is.null(result$retry)) {
    cat("\n", result$retry$prompt, "\n\n", result$retry$reply, "\n", sep = "")
  }
  if (length(result$problems) > 0) {
    cat("\nChecks failed:", result$problems, sep = "\n")
  }
  invisible(result)
}

# Items -------------------------------------------------------------------------------

# Own survey, whole items with meaning errors in runs 2026-10-10-1727 and -1839 (then
# numbered Q6, Q10, Q16, Q17, Q18 and Q32e): "Ongehuwd en nooit gehuwd geweest" as
# "Unmarried and never married" (Q6), "familie" as "family" (Q12), "gevolgd" as
# "completed" (Q21, and Q23 for the father), "opleiding" as "training"
# or "course" (Q22, Q25) and "tegenwoordig" dropped (Q58e, below with its battery)
show_prompt("own2026_education_nl", "item")
test_part("own2026_marital_status_nl", "item")
test_part("own2026_contact_relatives_nl", "item")
test_part("own2026_education_nl", "item")
test_part("own2026_education_diploma_nl", "item")
test_part("own2026_education_father_nl", "item")
test_part("own2026_current_education_nl", "item")

# Glossary terms: in the question (Q16, Q46, Q56a), in the options (Q26, Q30), in a
# compound (Q30 "Bijstandsuitkering", Q55 "Tweede Kamerverkiezingen") and two to merge
# (Q30 "WIA- of WAO-uitkering"); mid-sentence, where an entry written with a capital
# for an option has to be lowercased (Q10, Q31), and three in one sentence (Q37)
test_part("own2026_housing_benefit_nl", "item")
test_part("own2026_work_status_nl", "item")
test_part("own2026_benefits_nl", "item")
test_part("own2026_care_postponed_excess_nl", "item")
test_part("own2026_trust_parliament_nl", "item")
test_part("own2026_partner_status_nl", "item")
test_part("own2026_unemployment_benefit_duration_nl", "item")
test_part("own2026_benefit_repayment_nl", "item")
test_part("own2026_voted_nl", "item")

# A battery in order, so each item has the earlier ones in memory
memory <- new_cache()
test_part("own2026_voting_important_nl", "item")
test_part("own2026_politicians_promises_nl", "item")
test_part("own2026_government_interference_nl", "item")
test_part("own2026_no_say_nl", "item")
show_prompt("own2026_free_speech_nl", "item")
test_part("own2026_free_speech_nl", "item")
