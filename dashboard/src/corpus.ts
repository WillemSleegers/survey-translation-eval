// Shapes follow corpus/schema.yaml.
// A questionnaire in its source language.
export type Survey = {
  survey_id: string
  // The questionnaire edition, for display, e.g. 'ESS10'
  title: string
  license: string
  source_language: string
  // In questionnaire order
  blocks: Block[]
}

// A version: a survey's translations into one language, e.g. ess10_nl
export type Version = { version_id: string; language: string }

const versionId = (surveyId: string, language: string) => `${surveyId}_${language}`

// The ISO 639-1 part of a BCP 47 tag: en of en-GB
export const languageCode = (tag: string) => tag.split('-')[0]

export type Block = { block_id: string; title: string }

// What a translation into a language is given (briefs.json): who it is for, the fixed
// translations of terms, and source-language fills for the source's placeholders, e.g.
// { "[country]": "the Netherlands" }.
export type Brief = {
  target_language: string
  respondent_country?: string
  register?: string
  reading_level?: string
  glossary?: { term: string; translation: string }[]
  placeholders?: Record<string, string>
}

// The text fields of an element: question_text and response_options (and optionally stem)
// for a question, text for an intro; instructions for either.
export type Texts = {
  stem?: string
  question_text?: string
  response_options?: string[]
  text?: string
  instructions?: string
}

export type Translation = Texts & {
  item_id: string
  language: string
  // Added on load, from the survey_id and language
  version_id: string
  page?: string
  notes?: string
  adapted?: boolean
  // Corpus-authored version with the adaptation undone; see corpus/schema.yaml.
  faithful?: Texts
}

type SourceItem = Texts & {
  item_id: string
  kind: 'question' | 'intro'
  page?: string
  question_number?: string
  variable?: string
  answer_type?: 'choice' | 'numeric' | 'open'
  translator_guidance?: string
  topic?: string
  notes?: string
  translations?: Omit<Translation, 'version_id'>[]
}

export type Item = Omit<SourceItem, 'translations'> & {
  survey_id: string
  // Its block's block_id
  block: string
  program: string
  translations: Translation[]
}

// survey.json: the survey, with its elements in its blocks
const surveyFiles = import.meta.glob<
  Omit<Survey, 'blocks'> & { blocks: (Block & { items: SourceItem[] })[] }
>(
  '../../corpus/*/survey.json',
  { eager: true, import: 'default' },
)

const briefFiles = import.meta.glob<Brief[]>('../../corpus/*/briefs.json', {
  eager: true,
  import: 'default',
})

const programFromPath = (path: string) => path.split('/').at(-2) ?? ''

export const surveys: Record<string, Survey> = Object.fromEntries(
  Object.values(surveyFiles).map((s) => [
    s.survey_id,
    { ...s, blocks: s.blocks.map(({ block_id, title }) => ({ block_id, title })) },
  ]),
)

// The own and test surveys, which we wrote: their translation was never fielded but
// written for the corpus, as the reference.
const ownSurveys = new Set(
  Object.entries(surveyFiles)
    .filter(([path]) => ['own', 'test'].includes(programFromPath(path)))
    .map(([, s]) => s.survey_id),
)
export const isOwn = (survey?: Survey) => ownSurveys.has(survey?.survey_id ?? '')

// The briefs by version_id; a program's briefs are for its survey
const briefs = new Map(
  Object.entries(briefFiles).flatMap(([path, rows]) => {
    const { survey_id } = surveyFiles[path.replace('briefs.json', 'survey.json')]
    return rows.map((b) => [versionId(survey_id, languageCode(b.target_language)), b])
  }),
)

// The brief for translating into a version, if it has one
export const briefFor = (target?: Version) => target && briefs.get(target.version_id)

export const items: Item[] = Object.entries(surveyFiles).flatMap(([path, survey]) =>
  survey.blocks.flatMap((block) =>
    block.items.map((item) => ({
      ...item,
      survey_id: survey.survey_id,
      block: block.block_id,
      translations: (item.translations ?? []).map((t) => ({
        ...t,
        version_id: versionId(survey.survey_id, t.language),
      })),
      program: programFromPath(path),
    })),
  ),
)

// Every version translated into, by version_id
export const versions: Record<string, Version> = Object.fromEntries(
  items.flatMap((item) =>
    item.translations.map((t) => [t.version_id, { version_id: t.version_id, language: t.language }]),
  ),
)

const displayNames = new Intl.DisplayNames(['en'], { type: 'language' })

export const languageName = (code: string) => {
  try {
    return displayNames.of(code) ?? code
  } catch {
    return code
  }
}

export const PLACEHOLDER = /(\[[^\]]+\])/

// A benchmark run from scripts/translate.R, its settings: runs/<run_id>.json without its
// translations.
export type Run = {
  run_id: string
  date: string
  corpus_commit: string
  provider: string
  model: string
  params: Record<string, unknown>
  // Extra fields sent with each request, e.g. { reasoning_effort: 'none' }.
  api_args?: Record<string, unknown>
  direction: string
  programs: string[]
  // 'part' (part by part) or 'item' (the whole item in one request); absent in runs from
  // before it was added, whose prompts show which they were.
  unit?: 'part' | 'item'
  // The kinds of context given, e.g. ['item', 'translated']; in earlier runs 'none' or
  // 'block', and absent in runs from before it was added, which had none.
  context?: string | string[]
  // Whether a part translated before in the run got that translation again; absent in
  // runs from before it was added, which didn't.
  reuse?: boolean
  // The system prompt as written; since it is a template too (runs with
  // fielding_sentences), each version's filled-in one is in item_prompts or
  // part_prompts.
  system_prompt: string
  // The template, and (in runs since it was added) as each version got it: filled in but
  // for the item itself. Runs from before the part-by-part runs, and unit 'item'.
  item_prompt?: string
  item_prompts?: {
    survey_id: string
    version_id: string
    system_prompt?: string
    item_prompt: string
  }[]
  // Runs since the item is translated part by part: the prompt for each part, and (since
  // they got their own) the prompt for the response options.
  part_prompt?: string
  options_prompt?: string
  part_prompts?: {
    survey_id: string
    version_id: string
    system_prompt?: string
    part_prompt: string
    options_prompt?: string
  }[]
  // The heading each kind of context got in the prompt, by kind; block and page as
  // block_before, block_after etc. Absent in runs from before the headings were a setting.
  context_headings?: Record<string, string>
  // The sentence each fact about the fielding translated into got in the system prompt.
  // Runs that have it also give each kind of context between its own tags, without a
  // <context> wrapper, and their memory is the run's own translations.
  fielding_sentences?: Record<string, string>
  // Whether each translation was checked and, with problems, retried once; with checks,
  // the message for each kind of problem and the prompt asking for a corrected one.
  checks?: boolean
  check_messages?: Record<string, string>
  retry_prompt?: string
}

export type RunTranslation = {
  input_id: string
  reference_id: string
  adapted: boolean
  // A question's parts, or an intro's text
  stem?: string
  question?: string
  options?: string[]
  text?: string
  // Absent in runs from before instructions were translated
  instructions?: string
  notes: string
  // The model's replies as they came, by part ('item' for unit item); absent in runs from
  // before they were saved.
  replies?: Record<string, string>
  // The system prompt the item got, with only its glossary entries; absent in runs from
  // before it was saved, which gave every item the whole glossary.
  system_prompt?: string
  // With checks: for the parts retried, the retry prompt and the reply to it
  retries?: Record<string, { prompt: string; reply: string }>
}

const runFiles = import.meta.glob<Run & { translations: RunTranslation[] }>(
  '../../runs/*.json',
  { eager: true, import: 'default' },
)

export const runs: Record<string, Run> = Object.fromEntries(
  Object.values(runFiles).map(({ translations: _, ...run }) => [run.run_id, run]),
)

// Each run's translations by input_id.
const runTranslations: Record<string, Map<string, RunTranslation>> = Object.fromEntries(
  Object.values(runFiles).map((run) => [
    run.run_id,
    new Map(run.translations.map((row) => [row.input_id, row])),
  ]),
)

// The language a run translated into, e.g. 'en' for 'nl-en'.
export const runLanguage = (run: Run) => run.direction.split('-')[1]

// A run is named by its model, whether it translated whole items, and its date when
// another run used the same model.
export const runLabel = (run: Run) => {
  const shared = Object.values(runs).filter((r) => r.model === run.model).length > 1
  return [
    languageName(runLanguage(run)),
    run.model,
    ...(run.unit === 'item' ? ['whole item'] : []),
    ...(shared ? [run.date] : []),
  ].join(' ')
}

export type Pair = { item: Item; translation: Translation }

// What a column can show for a source → target pair. A translation without a faithful
// version wasn't adapted, so its fielded text is the faithful one. A run shows the model's
// translation of whichever side the run translated.
export type RunVersion = `run:${string}`
export type VersionId = 'source' | 'fielded' | 'faithful' | RunVersion

export const isRunVersion = (version: VersionId): version is RunVersion =>
  version.startsWith('run:')

export const runOf = (version: RunVersion) => runs[version.slice('run:'.length)]

// A run's translations by input_id
export const runRows = (runId: string) => runTranslations[runId] ?? new Map<string, RunTranslation>()

// A run's translation of a pair, in either direction
export const runRow = (runId: string, { item, translation }: Pair) => {
  const rows = runTranslations[runId]
  return rows?.get(translation.item_id) ?? rows?.get(item.item_id)
}

const runTranslation = (pair: Pair, version: RunVersion) =>
  runRow(version.slice('run:'.length), pair)

// Whether a run translated this pair, in either direction.
export const inRun = (pair: Pair, version: RunVersion) => Boolean(runTranslation(pair, version))

export const versionTexts = (pair: Pair, version: VersionId): Texts => {
  const { item, translation } = pair
  if (version === 'source') return item
  if (version === 'faithful' && translation.faithful) return { ...translation, ...translation.faithful }
  if (isRunVersion(version)) {
    const row = runTranslation(pair, version)
    return row
      ? {
          stem: row.stem,
          question_text: row.question,
          response_options: row.options,
          text: row.text,
          instructions: row.instructions,
        }
      : {}
  }
  return translation
}
