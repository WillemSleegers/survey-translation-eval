# Check that the dashboard rebuilds the prompts a run sends (dashboard/src/prompts.ts) the
# way scripts/translate.R builds them. Dry runs translate the whole corpus with a chat
# that sends nothing: it records each prompt and replies with the text it was given to
# translate. Each run's settings cover a unit, a direction and the context kinds; the
# dashboard then rebuilds each run's prompts from the saved run and the corpus, and every
# prompt must come out the same. Sends nothing to a model. Run from the repo root:
#
#   Rscript scripts/check_prompts.R

suppressMessages(source("scripts/translate.R"))

dir <- file.path(tempdir(), "check_prompts")
unlink(dir, recursive = TRUE)
dir.create(dir)

# Each a run: its unit, direction, programs, context and reuse
runs <- list(
  list(unit = "part", direction = "nl-en", programs = c("own", "gm"), context = context_kinds),
  list(unit = "part", direction = "en-nl", programs = c("eb", "ess", "issp"), context = context_kinds),
  list(unit = "part", direction = "nl-en", programs = c("eb", "ess", "issp"), context = context_kinds),
  list(unit = "part", direction = "nl-en", programs = "own", context = default_context, reuse = TRUE),
  list(unit = "item", direction = "nl-en", programs = c("own", "gm"), context = context_kinds),
  list(unit = "item", direction = "en-nl", programs = c("eb", "ess", "issp"), context = context_kinds)
)

# The text a prompt gives to translate, as the reply: between the <translate> tags
echo <- function(prompt) {
  str_match(prompt, regex("<translate>\\n(.*)\\n</translate>", dotall = TRUE))[, 2]
}

iwalk(runs, \(settings, i) {
  sent <- character()
  chat <- stand_in_chat("check", "echo", \(prompt, system_prompt) {
    sent <<- c(sent, as.character(prompt))
    echo(prompt)
  })
  run_id <- str_c("check_", i)
  suppressMessages(run_translation(
    chat,
    settings$direction,
    settings$programs,
    unit = settings$unit,
    context = settings$context,
    reuse = settings$reuse %||% FALSE,
    run_id = run_id,
    dir = dir
  ))
  write_json(sent, file.path(dir, str_c(run_id, ".sent.json")), pretty = TRUE)
})

status <- system2("node", c("dashboard/scripts/check-prompts.ts", dir))
quit(status = status)
