# A run translated by Claude Code subagents instead of a model behind an API: the prompts
# are written to a file, Claude Code gives each one to a fresh subagent and writes the
# replies to another file, and the replies are then read back into a run like any other.
# The prompts and the reading of the replies are those of scripts/translate.R; only how a
# prompt reaches the model differs. Unit "item" only and without memory: part by part, a
# part's prompt holds the parts translated before it, and memory holds the earlier
# items' translations, so the prompts can't all be written up front.
#
# Run from the repo root: the settings, then step 1; ask Claude Code to translate
# claude_code/prompts.jsonl into claude_code/replies.jsonl; then step 2.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

direction <- "nl-en"
programs <- "own"
context <- "guidance" # any of context_kinds but memory, item and translated
n <- NULL # the first n pairs only, for a quick try; NULL for all
system_prompt <- default_item_system_prompt
item_prompt <- default_item_prompt
fielding_sentences <- default_fielding_sentences
context_headings <- default_context_headings
# What run.json records as the model: the model the subagents ran on
model <- "claude-opus-5-5"

dir <- "claude_code"
prompts_file <- file.path(dir, "prompts.jsonl")
replies_file <- file.path(dir, "replies.jsonl")

# Functions ---------------------------------------------------------------------------

# Stands in for an ellmer chat object, with the methods translate.R calls: respond(prompt,
# system_prompt) gives the reply, and run.json records provider "Claude Code", the model,
# and no params.
claude_code_chat <- function(model, respond) {
  settings <- S7::new_class(
    "claude_code_settings",
    properties = list(
      name = S7::class_character,
      params = S7::class_list,
      extra_args = S7::class_list
    )
  )(name = "Claude Code", params = list(), extra_args = list())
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

# The pairs a run translates and the lookup for their context, as run_translation() sets
# them up
run_pairs <- function(programs, n) {
  pairs <- read_pairs(programs)
  lookup <- set_names(pairs, map_chr(pairs, pair_key))
  list(pairs = if (is.null(n)) pairs else head(pairs, n), lookup = lookup)
}

# Step 1: write each pair's system prompt and prompt to prompts_file, one JSON line each
# with an id and the input_id, without sending anything
write_prompts <- function() {
  if ("memory" %in% context) {
    stop("memory needs the earlier items' replies, so it can't be written up front")
  }
  sent <- list()
  chat <- claude_code_chat(model, \(prompt, system_prompt) {
    sent[[length(sent) + 1]] <<- list(system = system_prompt, prompt = as.character(prompt))
    ""
  })
  run <- run_pairs(programs, n)
  results <- suppressMessages(translate_pairs(
    chat,
    run$pairs,
    direction,
    "item",
    setdiff(context, c("item", "translated")),
    run$lookup,
    system_prompt,
    NULL,
    NULL,
    item_prompt,
    context_headings,
    fielding_sentences
  ))
  lines <- map2_chr(seq_along(sent), sent, \(id, s) {
    toJSON(
      list(id = id, input_id = results[[id]]$input_id, system = s$system, prompt = s$prompt),
      auto_unbox = TRUE
    )
  })
  dir.create(dir, showWarnings = FALSE)
  writeLines(lines, prompts_file)
  message(length(lines), " prompts written to ", prompts_file)
}

# Step 2: a run from the replies in replies_file (one JSON line per prompt: id and
# reply), saved to runs/ like any other
run_from_replies <- function() {
  prompts <- stream_in(file(prompts_file), verbose = FALSE)
  replies <- stream_in(file(replies_file), verbose = FALSE)
  by_prompt <- set_names(
    replies$reply[match(prompts$id, replies$id)],
    prompts$prompt
  )
  chat <- claude_code_chat(model, \(prompt, system_prompt) {
    reply <- by_prompt[[as.character(prompt)]]
    if (is.null(reply) || is.na(reply)) {
      stop("No reply for the prompt:\n", prompt)
    }
    reply
  })
  run_translation(
    chat,
    direction,
    programs,
    unit = "item",
    context = context,
    system_prompt = system_prompt,
    item_prompt = item_prompt,
    fielding_sentences = fielding_sentences,
    context_headings = context_headings,
    n = n
  )
}

# Run ---------------------------------------------------------------------------------

write_prompts()

# Ask Claude Code to translate claude_code/prompts.jsonl into claude_code/replies.jsonl,
# then:
results <- run_from_replies()
