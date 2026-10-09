// Shapes follow corpus/schema.md.
export type Survey = {
  survey_id: string
  program: string
  round: string
  language: string
  country?: string
  mode: 'interviewer' | 'web' | 'paper' | 'mixed'
  // Source-language fills for the source's placeholders, e.g. { "[country]": "the Netherlands" }.
  placeholders?: Record<string, string>
  source_url: string
  license: string
  // On a source fielding: its blocks, in questionnaire order.
  blocks?: Block[]
}

export type Block = { block_id: string; title: string }

// The text fields of an element: question_text and response_options (and optionally stem)
// for a question, text for an intro.
export type Texts = {
  stem?: string
  question_text?: string
  response_options?: string[]
  text?: string
}

export type Translation = Texts & {
  item_id: string
  survey_id: string
  page?: string
  instructions: string
  notes: string
  adapted?: boolean
  // Corpus-authored version with the adaptation undone; see corpus/schema.md.
  faithful?: Texts & { instructions?: string }
}

type SourceItem = Texts & {
  item_id: string
  survey_id: string
  kind: 'question' | 'intro'
  block: string
  page?: string
  question_number?: string
  variable?: string
  answer_type?: 'choice' | 'numeric' | 'open'
  instructions: string
  translator_guidance?: string
  topic?: string
  notes: string
  translations?: Translation[]
}

export type Item = Omit<SourceItem, 'translations'> & {
  program: string
  translations: Translation[]
}

const itemFiles = import.meta.glob<SourceItem[]>('../../corpus/*/items.json', {
  eager: true,
  import: 'default',
})
const surveyFiles = import.meta.glob<Survey[]>('../../corpus/*/surveys.json', {
  eager: true,
  import: 'default',
})

const programFromPath = (path: string) => path.split('/').at(-2) ?? ''

export const surveys: Record<string, Survey> = Object.fromEntries(
  Object.values(surveyFiles)
    .flat()
    .map((s) => [s.survey_id, s]),
)

export const items: Item[] = Object.entries(itemFiles).flatMap(([path, rows]) =>
  rows.map((item) => ({
    ...item,
    translations: item.translations ?? [],
    program: programFromPath(path),
  })),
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

export type Pair = { item: Item; translation: Translation }

// What a column can show for a source → target pair. A translation without a faithful
// version wasn't adapted, so its fielded text is the faithful one.
export type VersionId = 'source' | 'fielded' | 'faithful'

export const versionTexts = ({ item, translation }: Pair, version: VersionId): Texts => {
  if (version === 'source') return item
  if (version === 'faithful' && translation.faithful) return { ...translation, ...translation.faithful }
  return translation
}
