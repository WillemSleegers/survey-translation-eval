# Run a translation of the corpus: set the parameters below and run from the repo root,
# top to bottom. The functions are in scripts/translate.R.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

direction <- "nl-en" # or "en-nl"
programs <- "own" # any of ess, eb, issp, gm, own and test
unit <- "item" # or "part": each part in its own request
# The kinds of context to give: any of preceding, block, page, memory, guidance, item
# and translated (see context_kinds in scripts/translate.R)
context <- default_context # e.g. c(default_context, "block")
reuse <- FALSE # TRUE: a stem, question or options translated before get that translation
# TRUE: check every translation (glossary, words left in the source language, options,
# missing or added lines) and, when it fails, ask once for a corrected one
checks <- FALSE
n <- 5 # the first n pairs only, for a quick try; NULL for all

# The defaults are in scripts/translate.R; replace any with your own text. The part,
# options and item prompts are templates: see default_part_prompt for their
# placeholders.
system_prompt <- if (unit == "item") default_item_system_prompt else default_system_prompt
part_prompt <- default_part_prompt
options_prompt <- default_options_prompt
item_prompt <- default_item_prompt
# The sentence each fact about the fielding translated into (respondent_country,
# register, reading level, glossary) gets in the system prompt
fielding_sentences <- default_fielding_sentences
# The heading of each kind of context in the prompt, by kind
context_headings <- default_context_headings
# With checks: the message for each kind of problem, and the prompt asking for a
# corrected translation
check_messages <- default_check_messages
retry_prompt <- default_retry_prompt

# Any ellmer chat object, e.g. chat_google_gemini(model = "gemini-2.5-flash").
# reasoning_effort "none" turns thinking off whatever LM Studio's own setting is; ellmer's
# params() drops it for LM Studio, so it goes in api_args.
chat <- chat_lmstudio(
  model = "google/gemma-4-12b", # see models_lmstudio() for the models you have
  params = params(temperature = 0),
  api_args = list(reasoning_effort = "none")
)

# Run ---------------------------------------------------------------------------------

results <- run_translation(
  chat, direction, programs,
  unit = unit,
  context = context,
  reuse = reuse,
  system_prompt = system_prompt,
  part_prompt = part_prompt,
  options_prompt = options_prompt,
  item_prompt = item_prompt,
  fielding_sentences = fielding_sentences,
  context_headings = context_headings,
  checks = checks,
  check_messages = check_messages,
  retry_prompt = retry_prompt,
  n = n
)

View(compare_translations(results, programs))
