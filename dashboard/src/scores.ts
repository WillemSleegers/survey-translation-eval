// The scores of a run's translations against the references, from scripts/score.R:
// scores/<run_id>.json, one row per field or response option. The dashboard can't compute
// them itself (ditto is an R package, BERTScore needs a llama.cpp server), so it reads them.
// A run without a file shows no scores.
import { pairGroups, type PairSide } from '@/pairs'

// What a score is, as the file describes it, so a score added to score.R shows without a
// change here. BERTScore adds the embedding model and its baseline.
export type ScoreInfo = {
  label: string
  description?: string
  better: 'higher' | 'lower'
  range?: [number, number]
  model?: string
  baseline?: { language: string; f1: number; n: number }
}

export type ScoreField = 'text' | 'stem' | 'question' | 'instructions' | 'option'

export type ScoreRow = {
  input_id: string
  reference_id: string
  field: ScoreField
  // The option's position, from 1; null for other fields
  option: number | null
  // 'missing': only the reference has it; 'added': only the translation
  status: 'both' | 'missing' | 'added'
  exact: boolean
  match: boolean
  translation: string
  reference: string
  // By score name; empty unless status is 'both'
  scores: Record<string, number>
}

export type ScoreFile = {
  run_id: string
  direction: string
  scored: string
  corpus_commit: string
  ditto: { version: string; built: string }
  scores: Record<string, ScoreInfo>
  rows: ScoreRow[]
}

const files = import.meta.glob<ScoreFile>('../../scores/*.json', {
  eager: true,
  import: 'default',
})

export const scoreFiles: Record<string, ScoreFile> = Object.fromEntries(
  Object.values(files).map((file) => [file.run_id, file]),
)

// Each run's score rows by input_id
const rowsByInput: Record<string, Map<string, ScoreRow[]>> = Object.fromEntries(
  Object.values(scoreFiles).map((file) => {
    const rows = new Map<string, ScoreRow[]>()
    for (const row of file.rows) rows.set(row.input_id, [...(rows.get(row.input_id) ?? []), row])
    return [file.run_id, rows]
  }),
)

export const scoreRows = (runId: string, inputId: string) =>
  rowsByInput[runId]?.get(inputId) ?? []

// The names of the scores a file has, in its order
export const scoreNames = (file: ScoreFile) => Object.keys(file.scores)

// Each element's side of a pair by its id, as score.R's reference: the source with its
// placeholders filled, the translation as its faithful version. An element in more than
// one version keeps the last, as in score.R.
const sides = new Map<string, PairSide>()
for (const group of pairGroups.values())
  for (const pair of group.pairs) {
    sides.set(pair.source_id, pair.source)
    sides.set(pair.target_id, pair.target)
  }

const fieldText = (side: PairSide, row: ScoreRow) =>
  row.field === 'option' ? (side.options?.[(row.option ?? 0) - 1] ?? '') : (side[row.field] ?? '')

// Whether the reference has changed in the corpus since the row was scored
export const isStale = (row: ScoreRow) => {
  const side = sides.get(row.reference_id)
  return side !== undefined && fieldText(side, row) !== row.reference
}

// A score as shown: two decimals
export const formatScore = (value: number) => value.toFixed(2)

export const betterArrow = (info: ScoreInfo) => (info.better === 'higher' ? '↑' : '↓')

// A row's field as named in the dashboard
export const fieldName = (row: ScoreRow) =>
  row.field === 'option' ? `option ${row.option}` : row.field === 'text' ? 'intro text' : row.field

// The field types a run's summary is split by, in order
export const fieldTypes: { field: ScoreField; label: string }[] = [
  { field: 'option', label: 'Options' },
  { field: 'question', label: 'Questions' },
  { field: 'stem', label: 'Stems' },
  { field: 'instructions', label: 'Instructions' },
  { field: 'text', label: 'Intro text' },
]

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined

// How many fields, how many match exactly and after normalizing, how many are missing or
// added, and the mean of each score over the fields both sides have
export const summarize = (file: ScoreFile, rows: ScoreRow[]) => ({
  n: rows.length,
  exact: rows.filter((r) => r.exact).length,
  match: rows.filter((r) => r.match).length,
  missing: rows.filter((r) => r.status === 'missing').length,
  added: rows.filter((r) => r.status === 'added').length,
  means: Object.fromEntries(
    scoreNames(file).map((name) => [
      name,
      mean(rows.flatMap((r) => (r.scores[name] === undefined ? [] : [r.scores[name]]))),
    ]),
  ),
})
