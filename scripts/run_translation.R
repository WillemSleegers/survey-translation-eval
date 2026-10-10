# Run a translation of the corpus: set the parameters below and run from the repo root,
# top to bottom. The functions are in scripts/translate.R.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

direction <- "en-nl" # or "nl-en"
programs <- c("ess", "eb", "issp")
unit <- "part" # or "item": the whole item in one request
# The kinds of context to give: any of preceding, block, page, memory, instructions,
# guidance, item and translated (see context_kinds in scripts/translate.R)
context <- default_context # e.g. c(default_context, "block")
reuse <- FALSE # TRUE: a stem, question or options translated before get that translation
n <- 5 # the first n pairs only, for a quick try; NULL for all

# The defaults are in scripts/translate.R; replace any with your own text. The part,
# options and item prompts are templates: see default_part_prompt for their
# placeholders.
system_prompt <- if (unit == "item") default_item_system_prompt else default_system_prompt
part_prompt <- default_part_prompt
options_prompt <- default_options_prompt
item_prompt <- default_item_prompt
# The heading of each kind of context in the prompt, by kind
context_headings <- default_context_headings

# Any ellmer chat object, e.g. chat_google_gemini(model = "gemini-2.5-flash").
# reasoning_effort "none" turns thinking off whatever LM Studio's own setting is; ellmer's
# params() drops it for LM Studio, so it goes in api_args.
chat <- chat_lmstudio(
  model = "google/gemma-4-e4b", # see models_lmstudio() for the models you have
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
  context_headings = context_headings,
  n = n
)

View(compare_translations(results, programs))
