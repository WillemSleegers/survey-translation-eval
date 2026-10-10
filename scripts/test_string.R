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
# The heading of each kind of context in the prompt, by kind
context_headings <- default_context_headings

# Any ellmer chat object; see models_lmstudio() for the models you have.
# reasoning_effort "none" turns thinking off (see scripts/run_translation.R).
chat <- chat_lmstudio(
  model = "google/gemma-4-e4b",
  params = params(temperature = 0),
  api_args = list(reasoning_effort = "none")
)

pairs <- read_pairs("eb")
lookup <- set_names(pairs, map_chr(pairs, pair_key))

# The prompt an item's part ("stem", "question" or "options"), or the whole item
# ("item"), gets, for an item from the corpus (an item_id, e.g. "eb1002_qa2_1_nl")
# translated into the other language of its pair, with its pair's fielding and the
# default context. translated: the parts translated before it, e.g. list(stem = "What
# are your expectations …"), which a run takes from the model's replies.
prompt_for <- function(item_id, part, translated = list()) {
  pair <- detect(pairs, \(pair) item_id %in% c(pair$source_id, pair$target_id))
  if (is.null(pair)) {
    stop("No item ", item_id, " in the corpus")
  }
  side <- if (item_id == pair$source_id) "source" else "target"
  other <- setdiff(c("source", "target"), side)
  from <- pair[[str_c(side, "_language")]]
  to <- pair[[str_c(other, "_language")]]
  context <- if (part == "item") character() else default_context
  sections <- pair_context(pair, context, side, lookup, context_headings)
  if (part == "item") {
    build_item_prompt(
      pair[[side]],
      from,
      to,
      pair_fielding(pair, to),
      sections,
      item_prompt,
      context_headings
    )
  } else {
    build_prompt(
      pair[[side]],
      part,
      from,
      to,
      pair_fielding(pair, to),
      context,
      sections,
      translated,
      part_prompt,
      options_prompt,
      context_headings
    )
  }
}

# The system prompt for a part or the whole item
system_prompt_for <- function(part) {
  if (part == "item") item_system_prompt else system_prompt
}

# Print the system prompt and the prompt, without sending anything to the model
show_prompt <- function(item_id, part, translated = list()) {
  cat(
    system_prompt_for(part),
    "\n\n",
    prompt_for(item_id, part, translated),
    "\n",
    sep = ""
  )
}

# Send the prompt to the model and print its reply: the translation of that part only,
# or for the whole item the reply as it came, with its tags
test_part <- function(item_id, part, translated = list()) {
  prompt <- prompt_for(item_id, part, translated)
  reply <- if (part == "item") {
    send_prompt(chat, prompt, system_prompt_for(part))
  } else {
    translate_part(chat, prompt, part, system_prompt)
  }
  cat(reply, sep = "\n")
  invisible(reply)
}

# Items -------------------------------------------------------------------------------

# Battery items start lowercase ("your life in general?"), probably read as a
# continuation of the stem ending in "…"; one item from each battery where it happened,
# with the stem translation it got in run 2026-10-10-1053
qa2_stem <- list(
  stem = "What are your expectations for the next 12 months: will the next 12 months be better, worse, or the same regarding …"
)
show_prompt("eb1002_qa2_1_nl", "question", qa2_stem)
test_part("eb1002_qa2_1_nl", "question", qa2_stem)

d71_stem <- list(
  stem = "When you are with friends or family, would you say that you regularly, sometimes, or never talk about..."
)
test_part("eb1002_d71_1_nl", "question", d71_stem)

qc1_stem <- list(stem = "How attached are you to...")
test_part("eb1002_qc1_1_nl", "question", qc1_stem)

# Whole items: the battery items that came back lowercase part by part, D70 (its scale
# changed, "on the whole" dropped) and the QA1 battery (its stem worded differently from
# item to item)
show_prompt("eb1002_qa2_1_nl", "item")
c(
  str_c("eb1002_qa2_", 1:7, "_nl"),
  str_c("eb1002_qc1_", 1:3, "_nl"),
  "eb1002_d71_1_nl",
  "eb1002_d71_3_nl",
  "eb1002_d70_nl",
  str_c("eb1002_qa1_", 1:6, "_nl")
) |>
  walk(\(item_id) test_part(item_id, "item"))
