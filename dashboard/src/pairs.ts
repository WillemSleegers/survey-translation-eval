// The corpus as pairs for benchmarking, built the way scripts/translate.R builds them
// (read_pairs()): for each element and each of its translations, the two side by side,
// the source with its placeholders filled from the brief of the translation's language,
// the translation as its faithful version where it was adapted. The dashboard rebuilds a
// run's prompts from them (prompts.ts) and offers each version's for download; their
// fields are described in corpus/schema.yaml (group and pair).
import { briefFor, items, surveys, versions, type Item, type Texts } from '@/corpus'

// One side of a pair: a question's stem, question and options, or an intro's text, then
// instructions and page
export type PairSide = {
  stem?: string
  question?: string
  options?: string[]
  text?: string
  instructions: string
  page: string
}

export type Around = { before: string[]; after: string[] }

export type CorpusPair = {
  source_id: string
  target_id: string
  kind: Item['kind']
  block: string
  block_title: string
  topic: string
  adapted: boolean
  guidance: string
  source: PairSide
  target: PairSide
  context: {
    block: Around
    preceding: string[]
    source_page: Around
    target_page: Around
  }
}

export type PairGroup = {
  survey_id: string
  version_id: string
  source_language: string
  target_language: string
  respondent_country: string
  register: string
  reading_level: string
  glossary: { term: string; translation: string }[]
  pairs: CorpusPair[]
}

// How many earlier elements a pair's context.preceding lists
const PRECEDING = 5

// A text in pieces, its [placeholders] filled (a placeholder without a fill stays), with a
// fill that starts a sentence capitalised. A filled piece names its placeholder, so the
// corpus view can mark it.
export type FilledPiece = { text: string; placeholder?: string; filled?: boolean }

export const fillPieces = (text: string, fills: Record<string, string>): FilledPiece[] =>
  text.split(/(\[[^\]]+\])/).flatMap((part, i, parts) => {
    if (i % 2 === 0) return part ? [{ text: part }] : []
    const value = fills[part]
    if (value === undefined) return [{ text: part, placeholder: part, filled: false }]
    const before = parts.slice(0, i).join('')
    const atStart = !before.trim() || /[.?!…]\s+$/.test(before)
    const fill = atStart ? value.charAt(0).toUpperCase() + value.slice(1) : value
    return [{ text: fill, placeholder: part, filled: true }]
  })

const fillPlaceholders = (text: string, fills: Record<string, string>) =>
  fillPieces(text, fills)
    .map((piece) => piece.text)
    .join('')

const pairSide = (
  record: Texts & { page?: string },
  kind: Item['kind'],
  fills?: Record<string, string>,
): PairSide => {
  const f = fills ? (text: string) => fillPlaceholders(text, fills) : (text: string) => text
  const side =
    kind === 'intro'
      ? { text: f(record.text ?? '') }
      : {
          stem: f(record.stem ?? ''),
          question: f(record.question_text ?? ''),
          options: (record.response_options ?? []).map(f),
        }
  return { ...side, instructions: f(record.instructions ?? ''), page: record.page ?? '' }
}

// The ids around position i that share i's value of within (none when it is ''), before
// and after it
const beforeAfter = (ids: string[], i: number, within: string[]): Around => {
  if (!within[i]) return { before: [], after: [] }
  const same = ids.flatMap((id, j) => (j !== i && within[j] === within[i] ? [[id, j] as const] : []))
  return {
    before: same.filter(([, j]) => j < i).map(([id]) => id),
    after: same.filter(([, j]) => j > i).map(([id]) => id),
  }
}

const buildGroups = (): PairGroup[] => {
  const groups = new Map<string, PairGroup>()
  for (const item of items) {
    const survey = surveys[item.survey_id]
    for (const translation of item.translations) {
      const brief = briefFor(versions[translation.version_id])
      let group = groups.get(translation.version_id)
      if (!group) {
        group = {
          survey_id: item.survey_id,
          version_id: translation.version_id,
          source_language: survey.source_language,
          target_language: brief?.target_language ?? translation.language,
          respondent_country: brief?.respondent_country ?? '',
          register: brief?.register ?? '',
          reading_level: brief?.reading_level ?? '',
          glossary: brief?.glossary ?? [],
          pairs: [],
        }
        groups.set(translation.version_id, group)
      }
      const fills = brief?.placeholders ?? {}
      group.pairs.push({
        source_id: item.item_id,
        target_id: translation.item_id,
        kind: item.kind,
        block: item.block,
        block_title: survey.blocks.find((b) => b.block_id === item.block)?.title ?? '',
        topic: item.topic ?? '',
        adapted: Boolean(translation.adapted),
        guidance: fillPlaceholders(item.translator_guidance ?? '', fills),
        source: pairSide(item, item.kind, fills),
        target: pairSide({ ...translation, ...translation.faithful }, item.kind),
        context: {
          block: { before: [], after: [] },
          preceding: [],
          source_page: { before: [], after: [] },
          target_page: { before: [], after: [] },
        },
      })
    }
  }
  for (const { pairs } of groups.values()) {
    const ids = pairs.map((p) => p.source_id)
    pairs.forEach((pair, i) => {
      pair.context = {
        block: beforeAfter(ids, i, pairs.map((p) => p.block)),
        preceding: ids.slice(Math.max(0, i - PRECEDING), i),
        source_page: beforeAfter(ids, i, pairs.map((p) => p.source.page)),
        target_page: beforeAfter(ids, i, pairs.map((p) => p.target.page)),
      }
    })
  }
  return [...groups.values()]
}

// Every version's pairs, by version_id
export const pairGroups: Map<string, PairGroup> = new Map(
  buildGroups().map((g) => [g.version_id, g]),
)
