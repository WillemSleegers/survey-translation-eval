// The prompts a run sent for an item, rebuilt from run.json and corpus/*/pairs.json the way
// scripts/translate.R builds them (pair_context(), item_context(), build_prompt(),
// build_item_prompt()). Runs don't save them; keep this in step with translate.R by hand.
// The corpus is read as it is now, so an item edited since the run shows its new text.
// Runs with fielding_sentences give each kind of context between its own tags; earlier
// runs had them all between <context> tags, and are rebuilt that way.
import { runRow, runRowById, type Pair, type Run, type RunTranslation } from '@/corpus'

// An element as pairs.json gives it: a question's stem, question and options, or an
// intro's text; instructions for either.
type Element = {
  stem?: string
  question?: string
  options?: string[]
  text?: string
  instructions?: string
}

type Around = { before: string[]; after: string[] }

type CorpusPair = {
  source_id: string
  target_id: string
  guidance: string
  source: Element
  target: Element
  context: {
    block: Around
    preceding: string[]
    source_page: Around
    target_page: Around
  }
}

type Group = {
  source_survey_id: string
  target_survey_id: string
  source_language: string
  target_language: string
  pairs: CorpusPair[]
}

const groups = Object.values(
  import.meta.glob<Group[]>('../../corpus/*/pairs.json', { eager: true, import: 'default' }),
).flat()

const groupKey = (source: string, target: string) => `${source}>${target}`
const corpusGroups = new Map(
  groups.map((g) => [
    groupKey(g.source_survey_id, g.target_survey_id),
    { group: g, pairs: new Map(g.pairs.map((p) => [p.source_id, p])) },
  ]),
)

const languageNames: Record<string, string> = {
  en: 'English',
  nl: 'Dutch',
  de: 'German',
  fr: 'French',
}
const languageName = (code: string) => languageNames[code] ?? code

const defaultHeadings: Record<string, string> = {
  preceding: 'Directly before this item in the questionnaire:',
  block_before: 'Before this item in its block of questions:',
  block_after: 'After this item in its block of questions:',
  page_before: 'Before this item on its page:',
  page_after: 'After this item on its page:',
  memory: 'Earlier items in this block and their translations:',
  instructions: 'Instructions printed with this item:',
  guidance: 'Translator guidance for this item:',
  item: 'The other parts of this survey item, untranslated:',
  translated: 'The parts of this survey item translated so far:',
}

const partNames: Record<string, string> = {
  stem: 'battery stem',
  question: 'survey question',
  instructions: 'survey instructions',
  options: 'response options',
  text: 'survey intro',
  battery_item: 'battery item',
}

const partTags: Record<string, string> = {
  stem: 'stem',
  question: 'question',
  instructions: 'instructions',
  options: 'options',
  text: 'intro',
}

type Part = 'stem' | 'question' | 'instructions' | 'options' | 'text'

// The parts of an element, in order (element_parts()). Runs from before instructions were
// translated didn't have them as a part.
const elementParts = (el: Element, withInstructions: boolean): Part[] => {
  const instructions: Part[] = withInstructions && el.instructions ? ['instructions'] : []
  if (el.text !== undefined) return ['text', ...instructions]
  return [
    ...(el.stem ? (['stem'] as const) : []),
    'question',
    ...instructions,
    ...(el.options?.length ? (['options'] as const) : []),
  ]
}

const formatPart = (value: string | string[], part: Part) => {
  switch (part) {
    case 'stem':
      return `Stem: ${value}`
    case 'question':
      return `Question: ${value}`
    case 'instructions':
      return `Instructions: ${value}`
    case 'options':
      return `Response options:\n${[value].flat().map((o) => `- ${o}`).join('\n')}`
    case 'text':
      return `Intro: ${value}`
  }
}

const partValue = (el: Element, part: Part) => (part === 'options' ? el.options ?? [] : el[part] ?? '')

const formatElement = (el: Element, withInstructions: boolean) =>
  elementParts(el, withInstructions)
    .map((part) => formatPart(partValue(el, part), part))
    .join('\n')

// A heading with texts below it: between tags named after the kind (tagged runs), or
// apart (earlier runs); nothing when there are none
const formatSection = (tagged: boolean, heading: string, tag: string, texts: string[]) =>
  !texts.length
    ? []
    : tagged
      ? [`${heading}\n<${tag}>\n${texts.join('\n\n')}\n</${tag}>`]
      : [`${heading}\n\n${texts.join('\n\n')}`]

const formatParts = (tagged: boolean, heading: string, tag: string, parts: [Part, string | string[]][]) => {
  if (!parts.length) return []
  const text = parts.map(([part, v]) => formatPart(v, part)).join('\n')
  return [tagged ? `${heading}\n<${tag}>\n${text}\n</${tag}>` : `${heading}\n${text}`]
}

// A run's translation as an element, for memory
const rowElement = (row: RunTranslation): Element => ({
  stem: row.stem,
  question: row.question,
  options: row.options,
  text: row.text,
  instructions: row.instructions,
})

const partText = (el: Element, part: Part) =>
  part === 'options'
    ? (el.options ?? []).map((o, i) => `${i + 1}. ${o}`).join('\n')
    : (el[part] ?? '')

const itemText = (el: Element, withInstructions: boolean) =>
  elementParts(el, withInstructions)
    .map((part) => {
      const tag = partTags[part]
      const text = part === 'options' ? `\n${partText(el, part)}\n` : partText(el, part)
      return `<${tag}>${text}</${tag}>`
    })
    .join('\n')

// Fills {name} placeholders in one pass, as str_glue() does, so a filled-in value is never
// filled in again; a doubled brace stands for a literal one. A placeholder without a value
// stays, for a second pass.
const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{|\}\}|\{(\w+)\}/g, (match, name?: string) =>
    name === undefined ? match[0] : (values[name] ?? match),
  )

// The second pass, on a template already filled in but for the item: only its placeholders,
// since its literal braces are single by now.
const fillItem = (template: string, values: Record<string, string>) =>
  template.replace(/\{(context|part|text)\}/g, (match, name: string) => values[name] ?? match)

export type SentPrompt = { label: string; prompt?: string; reply?: string }

export type ItemPrompts = { system: string; prompts: SentPrompt[] }

// The system prompt and the prompts a run sent for a pair, each with the model's reply
// where the run saved it; undefined when the run didn't translate the pair.
export function itemPrompts(run: Run, runId: string, pair: Pair): ItemPrompts | undefined {
  const row: RunTranslation | undefined = runRow(runId, pair)
  const corpus = corpusGroups.get(groupKey(pair.item.survey_id, pair.translation.survey_id))
  const corpusPair = corpus?.pairs.get(pair.item.item_id)
  if (!row || !corpus || !corpusPair) return undefined
  const { group } = corpus

  const [from, to] = run.direction.split('-')
  const side = group.source_language === from ? 'source' : 'target'
  const other = side === 'source' ? 'target' : 'source'
  const input = corpusPair[side]
  const withInstructions = 'instructions' in row
  const unit = run.unit ?? (run.part_prompt ? 'part' : 'item')
  const tagged = run.fielding_sentences !== undefined
  const headings = { ...defaultHeadings, ...run.context_headings }
  let context = [run.context ?? []].flat()
  if (unit === 'item') context = context.filter((k) => k !== 'item' && k !== 'translated')

  // pair_context(): the sections from the corpus
  const lookup = (ids: string[]) =>
    ids.map((id) => corpus.pairs.get(id)).filter((p): p is CorpusPair => Boolean(p))
  const elements = (heading: string, tag: string, ids: string[]) =>
    formatSection(
      tagged,
      heading,
      tag,
      lookup(ids).map((p) => formatElement(p[side], withInstructions)),
    )
  // memory: the run's own translations (tagged runs), or the fielded ones (earlier runs)
  const memoryElement = (p: CorpusPair): Element | undefined => {
    if (!tagged) return p[other]
    const memoryRow = runRowById(runId, side === 'source' ? p.source_id : p.target_id)
    return memoryRow && rowElement(memoryRow)
  }
  const memory = lookup(corpusPair.context.block.before).flatMap((p) => {
    const translation = memoryElement(p)
    return translation
      ? [
          `${languageName(group[`${side}_language`])}:\n${formatElement(p[side], withInstructions)}\n\n` +
            `${languageName(group[`${other}_language`])}:\n${formatElement(translation, withInstructions)}`,
        ]
      : []
  })
  const page = corpusPair.context[`${side}_page`]
  const instructions = input.instructions ?? ''
  const sections = [
    ...(context.includes('preceding')
      ? elements(headings.preceding, 'preceding', corpusPair.context.preceding)
      : []),
    ...(context.includes('block')
      ? [
          ...elements(headings.block_before, 'block_before', corpusPair.context.block.before),
          ...elements(headings.block_after, 'block_after', corpusPair.context.block.after),
        ]
      : []),
    ...(context.includes('page')
      ? [
          ...elements(headings.page_before, 'page_before', page.before),
          ...elements(headings.page_after, 'page_after', page.after),
        ]
      : []),
    ...(context.includes('memory') ? formatSection(tagged, headings.memory, 'memory', memory) : []),
    ...(context.includes('instructions') && instructions
      ? formatSection(tagged, headings.instructions, 'instructions', [instructions])
      : []),
    ...(context.includes('guidance') && side === 'source' && corpusPair.guidance
      ? formatSection(tagged, headings.guidance, 'guidance', [corpusPair.guidance])
      : []),
  ]
  const itemContext = (rest: [Part, string | string[]][], translated: [Part, string | string[]][]) => {
    const all = [
      ...sections,
      ...formatParts(tagged, headings.item, 'item', rest),
      ...formatParts(tagged, headings.translated, 'translated', translated),
    ]
    return all.length || tagged ? all.join('\n\n') : '(none)'
  }
  // Tagged runs trim the filled-in prompt, so it starts at <translate> without context
  const finish = (prompt: string) => (tagged ? prompt.trim() : prompt)

  // The templates as this fielding pair got them, with {from}, {to} and {fielding} filled
  // in; runs that didn't save those get the templates filled in here, without {fielding}.
  const forGroup = (p: { source_survey_id: string; target_survey_id: string }) =>
    p.source_survey_id === group.source_survey_id && p.target_survey_id === group.target_survey_id
  const general = { from: languageName(from), to: languageName(to), fielding: '' }
  const template = (fielding: string | undefined, raw: string | undefined) =>
    fielding ?? fill(raw ?? '', general)
  const replies = row.replies ?? {}
  // With checks: the retry of a part, after its prompt
  const retry = (key: string, label: string): SentPrompt[] => {
    const r = row.retries?.[key]
    return r ? [{ label, prompt: r.prompt, reply: r.reply }] : []
  }

  if (unit === 'item') {
    const fielding = run.item_prompts?.find(forGroup)
    const prompt = fillItem(template(fielding?.item_prompt, run.item_prompt), {
      context: itemContext([], []),
      text: itemText(input, withInstructions),
    })
    return {
      system: row.system_prompt ?? fielding?.system_prompt ?? run.system_prompt,
      prompts: [
        { label: 'Prompt', prompt: finish(prompt), reply: replies.item },
        ...retry('item', 'Retry'),
      ],
    }
  }

  const fielding = run.part_prompts?.find(forGroup)
  const partPrompt = template(fielding?.part_prompt, run.part_prompt)
  const optionsPrompt = template(fielding?.options_prompt, run.options_prompt)
  const parts = elementParts(input, withInstructions)
  const reused = row.notes.match(/Reused from an earlier item: ([^.]*)\./)?.[1].split(', ') ?? []
  const translatedValue = (part: Part) => (part === 'options' ? row.options ?? [] : row[part] ?? '')
  const prompts = parts.flatMap((part, i): SentPrompt[] => {
    const name = part === 'question' && input.stem ? partNames.battery_item : partNames[part]
    const label = name[0].toUpperCase() + name.slice(1)
    if (reused.includes(partNames[part])) return [{ label: `${label}: reused from an earlier item` }]
    const rest = context.includes('item')
      ? parts.filter((p) => p !== part).map((p): [Part, string | string[]] => [p, partValue(input, p)])
      : []
    const translated = context.includes('translated')
      ? parts.slice(0, i).map((p): [Part, string | string[]] => [p, translatedValue(p)])
      : []
    const prompt = fillItem(part === 'options' ? optionsPrompt : partPrompt, {
      context: itemContext(rest, translated),
      part: name,
      text: partText(input, part),
    })
    return [{ label, prompt: finish(prompt), reply: replies[part] }, ...retry(part, `${label}: retry`)]
  })
  return { system: row.system_prompt ?? fielding?.system_prompt ?? run.system_prompt, prompts }
}
