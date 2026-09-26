// Shapes follow corpus/schema.md.
export type Survey = {
  survey_id: string
  program: string
  round: string
  language: string
  country?: string
  country_name?: string
  source_url: string
  license: string
}

export type Translation = {
  item_id: string
  survey_id: string
  question_text: string
  response_options: string[]
  instructions?: string
  notes?: string
}

type SourceItem = {
  item_id: string
  survey_id: string
  question_text: string
  response_options: string[]
  instructions?: string
  translator_guidance?: string
  topic?: string
  notes?: string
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

export const PLACEHOLDER = '[country]'

// A source item is shared by every translation nested under it, so [country] is left
// unresolved there. The fielding supplies the substitution.
export const resolvePlaceholders = (text: string, survey?: Survey) =>
  survey?.country_name ? text.replaceAll(PLACEHOLDER, survey.country_name) : text

export const hasPlaceholder = (text: string) => text.includes(PLACEHOLDER)
