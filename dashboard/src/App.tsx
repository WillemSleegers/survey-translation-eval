import { useEffect, useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import {
  items,
  surveys,
  languageName,
  versionTexts,
  type Item,
  type Pair,
  type Survey,
  type Texts,
  type VersionId,
} from '@/corpus'
import QuestionCard, { type Column } from '@/QuestionCard'
import { ThemeToggle } from '@/theme'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

const collectTopics = () =>
  [...new Set(items.map((i) => i.topic).filter((t): t is string => Boolean(t)))].sort()

// Surveys that items are sourced from — these drive the filter and the grouping.
const collectSourceSurveys = () =>
  [...new Set(items.map((i) => i.survey_id))]
    .map((id) => surveys[id])
    .filter((s): s is Survey => Boolean(s))
    .sort((a, b) => a.round.localeCompare(b.round))

// Languages that appear as a translation target — these drive the filter.
const collectTargetLanguages = () => {
  const codes = new Set<string>()
  for (const item of items) {
    for (const t of item.translations) {
      const survey = surveys[t.survey_id]
      if (survey) codes.add(survey.language)
    }
  }
  return [...codes].sort()
}

const searchText = (item: Item) =>
  [
    item.item_id,
    item.variable,
    item.stem,
    item.question_text,
    item.text,
    item.topic,
    ...(item.response_options ?? []),
    ...item.translations.flatMap((t) => [
      t.item_id,
      t.stem,
      t.question_text,
      t.text,
      ...(t.response_options ?? []),
      t.faithful?.stem,
      t.faithful?.question_text,
      t.faithful?.text,
      ...(t.faithful?.response_options ?? []),
    ]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

type Group = {
  key: string
  source?: Survey
  target?: Survey
  pairs: Pair[]
}

// Consecutive pairs of the same block, so each block gets its title once.
const splitByBlock = (pairs: Pair[]) => {
  const runs: { block: string; pairs: Pair[] }[] = []
  for (const pair of pairs) {
    const last = runs.at(-1)
    if (last?.block === pair.item.block) last.pairs.push(pair)
    else runs.push({ block: pair.item.block, pairs: [pair] })
  }
  return runs
}

const sameScale = (a: Texts, b: Texts) =>
  a.stem === b.stem &&
  JSON.stringify(a.response_options ?? []) === JSON.stringify(b.response_options ?? [])

// Consecutive questions that share a stem and response options in both shown versions form a
// battery, rendered as one card.
const splitByUnit = (pairs: Pair[], versions: VersionId[]) => {
  const units: Pair[][] = []
  for (const pair of pairs) {
    const head = units.at(-1)?.[0]
    const joins =
      head &&
      pair.item.kind === 'question' &&
      head.item.kind === 'question' &&
      Boolean(pair.item.stem) &&
      versions.every((v) => sameScale(versionTexts(head, v), versionTexts(pair, v)))
    if (joins) units.at(-1)!.push(pair)
    else units.push([pair])
  }
  return units
}

type Choice = { left: VersionId; right: VersionId }
const DEFAULT_CHOICE: Choice = { left: 'source', right: 'fielded' }

const versionLabel = (version: VersionId, source?: Survey, target?: Survey) =>
  version === 'source'
    ? `${languageName(source?.language ?? '')} source`
    : `${languageName(target?.language ?? '')} ${version}`

const versionLang = (version: VersionId, source?: Survey, target?: Survey) =>
  version === 'source' ? source?.language : target?.language

// One group per source → target fielding, so links and round live in a single header.
const groupByFielding = (list: Item[]) => {
  const groups = new Map<string, Group>()
  for (const item of list) {
    for (const translation of item.translations) {
      const key = `${item.survey_id}>${translation.survey_id}`
      let group = groups.get(key)
      if (!group) {
        group = {
          key,
          source: surveys[item.survey_id],
          target: surveys[translation.survey_id],
          pairs: [],
        }
        groups.set(key, group)
      }
      group.pairs.push({ item, translation })
    }
  }
  return [...groups.values()]
}

function VersionSelect({
  value,
  versions,
  label,
  onChange,
  source,
  target,
}: {
  value: VersionId
  versions: VersionId[]
  label: string
  onChange: (version: VersionId) => void
  source?: Survey
  target?: Survey
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as VersionId)}>
      <SelectTrigger
        aria-label={label}
        className="h-auto border-0 p-0 font-semibold dark:bg-transparent dark:hover:bg-transparent"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {versions.map((v) => (
          <SelectItem key={v} value={v}>
            {versionLabel(v, source, target)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function FieldingHeader({
  source,
  target,
  versions,
  choice,
  onChoice,
}: {
  source?: Survey
  target?: Survey
  versions: VersionId[]
  choice: Choice
  onChoice: (choice: Choice) => void
}) {
  const link = (survey: Survey | undefined, label: string) =>
    survey?.source_url ? (
      <a
        href={survey.source_url}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-4"
      >
        {label}
      </a>
    ) : (
      label
    )
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-baseline gap-3 text-lg font-semibold tracking-tight">
          {source?.round}
          <span className="text-sm font-normal text-muted-foreground">
            {languageName(source?.language ?? '')} to {languageName(target?.language ?? '')}
          </span>
        </h2>
        <p className="flex gap-4 text-xs text-muted-foreground">
          {link(source, 'source PDF')}
          {link(target, 'translation PDF')}
        </p>
      </div>
      {/* Lines up with the text in the two columns of the cards below (px-px for their border). */}
      <div className="grid grid-cols-2 px-px *:px-5">
        <VersionSelect
          label="Left column"
          value={choice.left}
          versions={versions}
          onChange={(left) => onChoice({ ...choice, left })}
          source={source}
          target={target}
        />
        <VersionSelect
          label="Right column"
          value={choice.right}
          versions={versions}
          onChange={(right) => onChoice({ ...choice, right })}
          source={source}
          target={target}
        />
      </div>
    </div>
  )
}

// Hovering a row or option lights up its counterpart in the other column.
function useLinkedHover() {
  useEffect(() => {
    let lit: string | null = null
    const onOver = (e: MouseEvent) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k ?? null
      if (key === lit) return
      document.querySelectorAll('.hl').forEach((el) => el.classList.remove('hl'))
      lit = key
      if (key)
        document
          .querySelectorAll(`[data-k="${CSS.escape(key)}"]`)
          .forEach((el) => el.classList.add('hl'))
    }
    document.addEventListener('mouseover', onOver)
    return () => document.removeEventListener('mouseover', onOver)
  }, [])
}

export default function App() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [language, setLanguage] = useState('all')
  const [survey, setSurvey] = useState('all')
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  useLinkedHover()

  const topics = useMemo(collectTopics, [])
  const languages = useMemo(collectTargetLanguages, [])
  const sourceSurveys = useMemo(collectSourceSurveys, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .map((item) => ({
        ...item,
        translations: item.translations.filter(
          (t) => language === 'all' || surveys[t.survey_id]?.language === language,
        ),
      }))
      .filter((item) => survey === 'all' || item.survey_id === survey)
      .filter((item) => topic === 'all' || item.topic === topic)
      .filter((item) => item.translations.length > 0)
      .filter((item) => !q || searchText(item).includes(q))
  }, [query, survey, topic, language])

  const groups = useMemo(() => groupByFielding(visible), [visible])
  const q = query.trim()
  const filtered = Boolean(q) || survey !== 'all' || topic !== 'all' || language !== 'all'

  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <h1 className="mr-2 font-semibold tracking-tight">Survey Translation Corpus</h1>
          <Input
            type="search"
            className="min-w-0 flex-[1_1_260px]"
            placeholder="Search question text, options, item IDs…"
            aria-label="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select value={survey} onValueChange={setSurvey}>
            <SelectTrigger aria-label="Survey">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start">
              <SelectItem value="all">All surveys</SelectItem>
              {sourceSurveys.map((s) => (
                <SelectItem key={s.survey_id} value={s.survey_id}>
                  {s.round}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={topic} onValueChange={setTopic}>
            <SelectTrigger aria-label="Topic">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start">
              <SelectItem value="all">All topics</SelectItem>
              {topics.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger aria-label="Language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start">
              <SelectItem value="all">All languages</SelectItem>
              {languages.map((code) => (
                <SelectItem key={code} value={code}>
                  {languageName(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 pb-12">
        <p className="text-sm text-muted-foreground empty:hidden" aria-live="polite">
          {filtered && `${visible.length} of ${items.length} items`}
        </p>

        {visible.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX />
              </EmptyMedia>
              <EmptyTitle>No items match</EmptyTitle>
              <EmptyDescription>Try a different search or clear a filter.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-16">
            {groups.map((group) => {
              const choice = choices[group.key] ?? DEFAULT_CHOICE
              const versions: VersionId[] = group.pairs.some((p) => p.translation.faithful)
                ? ['source', 'fielded', 'faithful']
                : ['source', 'fielded']
              const column = (version: VersionId): Column => ({
                version,
                label: versionLabel(version, group.source, group.target),
                lang: versionLang(version, group.source, group.target),
              })
              return (
                <section key={group.key} className="flex flex-col gap-8">
                  <FieldingHeader
                    source={group.source}
                    target={group.target}
                    versions={versions}
                    choice={choice}
                    onChoice={(c) => setChoices((prev) => ({ ...prev, [group.key]: c }))}
                  />
                  <div className="flex flex-col gap-12">
                    {splitByBlock(group.pairs).map((run, i) => (
                      <div key={`${run.block}-${i}`} className="flex flex-col gap-3">
                        <h3 className="text-sm font-semibold">
                          {group.source?.blocks?.find((b) => b.block_id === run.block)?.title ??
                            run.block}
                        </h3>
                        <div className="flex flex-col gap-5">
                          {splitByUnit(run.pairs, [choice.left, choice.right]).map((unit) => (
                            <QuestionCard
                              key={unit[0].translation.item_id}
                              pairs={unit}
                              columns={[column(choice.left), column(choice.right)]}
                              target={group.target}
                              query={q}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </main>
    </>
  )
}
