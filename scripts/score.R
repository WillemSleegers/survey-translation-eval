# Score a run's translations against the references, field by field and option by
# option. Source this file and call score_runs() with run files; see the bottom of the
# file for an example. Paths are relative to the repo root.
#
# Each translated field is compared with the same field of the reference: an intro's
# text and instructions, a question's stem, question, instructions and each response
# option, the options by position. A field empty on both sides isn't counted. Each
# comparison gets:
#
#   exact      the two texts are identical
#   match      identical after normalize(): whitespace, the case of the first letter,
#              and typographic variants of quotes, apostrophes, dashes and ellipses
#   status     "both", "missing" (only the reference has it) or "added" (only the
#              translation has it), so a missing or extra option is counted, not
#              dropped
#
# and, where both sides have the field, the similarity scores of the ditto package's
# compare_strings() (https://github.com/WillemSleegers/ditto), each 0 to 1: levenshtein,
# jaccard_char and cosine (character-based), jaccard_word, bleu, chrf, rouge_1, rouge_l,
# meteor (in the language translated into), and ter and wer, for which lower is better.
# Fields only one side has get NA there. METEOR's fragmentation penalty gives an
# identical one-word text 0.5, so it says little about options and scale points.
#
# With bert = TRUE, two embedding scores too, from a llama.cpp server with a
# multilingual embedding model (see ditto::start_llama_server(); bge-m3 needs no task
# prefix): bertscore_f1, BERTScore rescaled by the score of unrelated questions in the
# same language (see embedding_baseline()), so unrelated text is near 0, and cosine_emb,
# the cosine of the two texts' mean-pooled embeddings, unrescaled.
#
# The reference is the pair's other side, as read_pairs() builds it: the English source
# with its placeholders filled for nl-en, the Dutch (its faithful version where adapted)
# for en-nl. Report the two directions separately: the English is the original, not a
# translation of the Dutch.

source("scripts/translate.R")

# Functions ---------------------------------------------------------------------------

# A text with what scoring shouldn't count as a difference taken out: runs of
# whitespace, the case of the first letter (small models start a battery item
# continuing the stem in lowercase), and typographic variants of quotes, apostrophes,
# dashes and ellipses
normalize <- function(text) {
  text |>
    str_replace_all("[\u2018\u2019\u201A\u2032`]", "'") |>
    str_replace_all("[\u201C\u201D\u201E\u2033]", "\"") |>
    str_replace_all("[\u2012\u2013\u2014\u2212]", "-") |>
    str_replace_all("\\.\\.\\.", "\u2026") |>
    str_squish() |>
    (\(t) str_c(str_to_lower(str_sub(t, 1, 1)), str_sub(t, 2)))()
}

# The fields of an element (a translation or a pair's side) as rows: field, option
# (its position, NA for other fields) and text
element_fields <- function(element) {
  singles <- intersect(c("text", "stem", "question", "instructions"), names(element))
  options <- as.character(unlist(element$options %||% list()))
  bind_rows(
    tibble(
      field = singles,
      option = NA_integer_,
      text = map_chr(singles, \(f) element[[f]] %||% "")
    ),
    tibble(field = rep("option", length(options)), option = seq_along(options), text = options)
  )
}

# One row per field of one translation, compared with its reference
score_translation <- function(translation, reference) {
  full_join(
    element_fields(translation) |> rename(translation = text),
    element_fields(reference) |> rename(reference = text),
    by = c("field", "option")
  ) |>
    mutate(
      translation = replace_na(translation, ""),
      reference = replace_na(reference, "")
    ) |>
    filter(translation != "" | reference != "") |>
    mutate(
      status = case_when(
        translation == "" ~ "missing",
        reference == "" ~ "added",
        .default = "both"
      ),
      exact = translation == reference,
      match = normalize(translation) == normalize(reference)
    )
}

# The BERTScore of unrelated text in a language (a code: nl, en): the mean over n
# random pairs of the corpus's questions and intros in that language, from every
# program, so the floor is that of survey text rather than of any sentences
embedding_baseline <- function(language, host, n = 400, seed = 1) {
  texts <- read_pairs(c("ess", "eb", "issp", "gm", "own", "test")) |>
    map(\(pair) {
      side <- if (language_code(pair$source_language) == language) {
        pair$source
      } else if (language_code(pair$target_language) == language) {
        pair$target
      }
      side$question %||% side$text
    }) |>
    unlist() |>
    discard(\(text) text == "") |>
    unique()
  ditto::bertscore_baseline(texts, host = host, n = n, seed = seed)
}

# ditto's similarity scores (see the top of the file) added to the rows where both
# sides have the field; language is the language translated into, for METEOR; with
# bert, the embedding scores too, from the server at host, rescaled by baseline
add_similarity <- function(rows, language, bert = FALSE, host = NULL, baseline = NULL) {
  both <- rows$status == "both"
  embedding <- if (bert) list(bert = TRUE, host = host, baseline = baseline) else list()
  similarity <- exec(
    ditto::compare_strings,
    rows$translation[both],
    rows$reference[both],
    language = language,
    !!!embedding
  ) |>
    select(-candidate, -reference)
  empty <- similarity[0, ][rep(NA_integer_, nrow(rows)), ]
  empty[both, ] <- similarity
  bind_cols(rows, empty)
}

# One row per field of every translation of the runs: the run's id, model and
# direction, the item, the field, both texts and the scores (see the top of the file).
# bert = TRUE adds the embedding scores, from a llama.cpp embedding server at host.
score_runs <- function(run_files, bert = FALSE, host = "http://localhost:8080") {
  baselines <- list()
  map(run_files, \(file) {
    run <- read_json(file)
    language <- language_code(str_split_1(run$direction, "-")[2])
    if (bert && is.null(baselines[[language]])) {
      baselines[[language]] <<- embedding_baseline(language, host)
    }
    references <- read_pairs(unlist(run$programs)) |>
      map(\(pair) {
        list(
          list(id = pair$source_id, kind = pair$kind, side = pair$source),
          list(id = pair$target_id, kind = pair$kind, side = pair$target)
        )
      }) |>
      list_flatten()
    references <- set_names(references, map_chr(references, "id"))

    map(run$translations, \(record) {
      target <- references[[record$reference_id]]
      score_translation(record, target$side) |>
        mutate(
          input_id = record$input_id,
          reference_id = record$reference_id,
          kind = target$kind,
          adapted = isTRUE(record$adapted),
          .before = 1
        )
    }) |>
      list_rbind() |>
      add_similarity(language, bert, host, baselines[[language]]) |>
      mutate(run_id = run$run_id, model = run$model, direction = run$direction, .before = 1)
  }) |>
    list_rbind()
}

# The similarity scores of compare_strings(), as named in a score table
similarity_scores <- c(
  "levenshtein", "jaccard_char", "cosine", "jaccard_word", "bleu", "chrf", "rouge_1",
  "rouge_l", "ter", "wer", "meteor", "bertscore_f1", "cosine_emb"
)

# The scores summed up by run and field: how many fields, how many exact and
# normalized matches, how many missing or added, and the mean of each of the given
# similarity scores over the fields both sides have
summarize_scores <- function(
  scores,
  by = c("direction", "model", "field"),
  similarity = c("chrf", "ter")
) {
  scores |>
    summarize(
      n = n(),
      exact = sum(exact),
      match = sum(match),
      missing = sum(status == "missing"),
      added = sum(status == "added"),
      across(all_of(similarity), \(x) mean(x, na.rm = TRUE)),
      .by = all_of(by)
    )
}

# Example -----------------------------------------------------------------------------

if (sys.nframe() == 0) {
  runs <- list.files("runs", "\\.json$", full.names = TRUE)
  scores <- score_runs(runs)
  print(summarize_scores(scores), n = Inf)
  print(summarize_scores(scores, c("direction", "model")), n = Inf)

  # With embeddings: start the server first, with a multilingual model
  # ditto::start_llama_server(model = "path/to/bge-m3-f16.gguf")
  # scores <- score_runs(runs, bert = TRUE)
  # summarize_scores(scores, similarity = c("chrf", "ter", "bertscore_f1", "cosine_emb"))
  # ditto::stop_llama_server()
}
