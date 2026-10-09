# Run a translation of the corpus: set the parameters below and run from the repo root,
# top to bottom. The functions are in scripts/translate.R.

source("scripts/translate.R")

# Settings ----------------------------------------------------------------------------

direction <- "en-nl" # or "nl-en"
programs <- c("ess", "eb", "issp")
n <- 5 # the first n pairs only, for a quick try; NULL for all

# The defaults are in scripts/translate.R; replace either with your own text. The item
# prompt is a template: see default_item_prompt for its placeholders.
system_prompt <- default_system_prompt
item_prompt <- default_item_prompt

# Any ellmer chat object, e.g. chat_google_gemini(model = "gemini-2.5-flash")
chat <- chat_lmstudio(
  model = "google/gemma-3-12b", # see models_lmstudio() for the models you have
  params = params(temperature = 0)
)

# Run ---------------------------------------------------------------------------------

results <- run_translation(
  chat, direction, programs,
  system_prompt = system_prompt,
  item_prompt = item_prompt,
  n = n
)

View(compare_translations(results, programs))
