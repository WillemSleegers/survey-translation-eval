import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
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
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'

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
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {versions.map((v) => (
            <SelectItem key={v} value={v}>
              {versionLabel(v, source, target)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

function FieldingHeader({ source, target }: { source?: Survey; target?: Survey }) {
  const link = (survey: Survey | undefined, label: string) =>
    survey?.source_url && (
      <Button variant="link" size="sm" asChild>
        <a href={survey.source_url} target="_blank" rel="noreferrer">
          {label}
        </a>
      </Button>
    )
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 className="flex items-baseline gap-3 text-lg font-semibold tracking-tight">
        {source?.round}
        <span className="text-sm font-normal text-muted-foreground">
          {languageName(source?.language ?? '')} to {languageName(target?.language ?? '')}
        </span>
      </h2>
      {/* Pulls the link buttons' padding out, so their text ends at the cards' edge. */}
      <div className="-mr-2.5">
        {link(source, 'Source PDF')}
        {link(target, 'Translation PDF')}
      </div>
    </div>
  )
}

// Column headers for the cards of a fielding. They line up with the two columns of the cards
// and stick below the page header while the fielding scrolls by.
function ColumnPickers({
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
  return (
    <div className="sticky top-(--header-h) z-5 -my-2 grid grid-cols-2 bg-background/90 py-2 backdrop-blur max-md:flex max-md:gap-2">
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

// One page per block of a fielding: the block's consecutive pairs, with the fielding they belong to.
type Page = { group: Group; block: string; pairs: Pair[] }

const paginate = (groups: Group[]): Page[] =>
  groups.flatMap((group) =>
    splitByBlock(group.pairs).map((run) => ({ group, block: run.block, pairs: run.pairs })),
  )

// Page numbers to show: the first, the last, and the current one with its neighbours, with
// null for the gaps.
const pageNumbers = (count: number, current: number) => {
  const shown = [...new Set([0, current - 1, current, current + 1, count - 1])]
    .filter((n) => n >= 0 && n < count)
    .sort((a, b) => a - b)
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1] > 1 ? [null, n] : [n]))
}

function PageNav({
  count,
  current,
  onPage,
}: {
  count: number
  current: number
  onPage: (page: number) => void
}) {
  if (count < 2) return null
  const go = (page: number) => (e: ReactMouseEvent) => {
    e.preventDefault()
    if (page >= 0 && page < count) onPage(page)
  }
  return (
    <Pagination>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            href="#"
            onClick={go(current - 1)}
            aria-disabled={current === 0}
            className={cn(current === 0 && 'pointer-events-none opacity-50')}
          />
        </PaginationItem>
        {pageNumbers(count, current).map((n, i) =>
          n === null ? (
            <PaginationItem key={`gap-${i}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={n}>
              <PaginationLink href="#" isActive={n === current} onClick={go(n)}>
                {n + 1}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <PaginationNext
            href="#"
            onClick={go(current + 1)}
            aria-disabled={current === count - 1}
            className={cn(current === count - 1 && 'pointer-events-none opacity-50')}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  )
}

function BlockPage({
  page: { group, block, pairs },
  choice,
  onChoice,
  query,
}: {
  page: Page
  choice: Choice
  onChoice: (choice: Choice) => void
  query: string
}) {
  const versions: VersionId[] = group.pairs.some((p) => p.translation.faithful)
    ? ['source', 'fielded', 'faithful']
    : ['source', 'fielded']
  const column = (version: VersionId): Column => ({
    version,
    label: versionLabel(version, group.source, group.target),
    lang: versionLang(version, group.source, group.target),
  })
  return (
    <section className="flex flex-col gap-6">
      <FieldingHeader source={group.source} target={group.target} />
      <ColumnPickers
        source={group.source}
        target={group.target}
        versions={versions}
        choice={choice}
        onChoice={onChoice}
      />
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">
          {group.source?.blocks?.find((b) => b.block_id === block)?.title ?? block}
        </h3>
        <div className="flex flex-col gap-5">
          {splitByUnit(pairs, [choice.left, choice.right]).map((unit) => (
            <QuestionCard
              key={unit[0].translation.item_id}
              pairs={unit}
              columns={[column(choice.left), column(choice.right)]}
              target={group.target}
              query={query}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

// Publishes the header's height as --header-h, so the column pickers stick right below it even
// when the header wraps.
function useHeaderHeight() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const header = ref.current
    if (!header) return
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`),
    )
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  return ref
}

export default function App() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [language, setLanguage] = useState('all')
  const [survey, setSurvey] = useState('all')
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [page, setPage] = useState(0)
  useLinkedHover()
  const headerRef = useHeaderHeight()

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

  const pages = useMemo(() => paginate(groupByFielding(visible)), [visible])
  const q = query.trim()
  const filtered = Boolean(q) || survey !== 'all' || topic !== 'all' || language !== 'all'
  const current = Math.min(page, pages.length - 1)

  // Changing a filter starts again at the first page.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      setPage(0)
    }
  const goToPage = (next: number) => {
    setPage(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <h1 className="mr-2 font-semibold tracking-tight">Survey Translation Corpus</h1>
          <Input
            type="search"
            className="min-w-0 flex-[1_1_260px]"
            placeholder="Search question text, options, item IDs…"
            aria-label="Search"
            value={query}
            onChange={(e) => filter(setQuery)(e.target.value)}
          />
          <Select value={survey} onValueChange={filter(setSurvey)}>
            <SelectTrigger aria-label="Survey">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All surveys</SelectItem>
                {sourceSurveys.map((s) => (
                  <SelectItem key={s.survey_id} value={s.survey_id}>
                    {s.round}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={topic} onValueChange={filter(setTopic)}>
            <SelectTrigger aria-label="Topic">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All topics</SelectItem>
                {topics.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={language} onValueChange={filter(setLanguage)}>
            <SelectTrigger aria-label="Language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All languages</SelectItem>
                {languages.map((code) => (
                  <SelectItem key={code} value={code}>
                    {languageName(code)}
                  </SelectItem>
                ))}
              </SelectGroup>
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
          <>
            <PageNav count={pages.length} current={current} onPage={goToPage} />
            <BlockPage
              page={pages[current]}
              choice={choices[pages[current].group.key] ?? DEFAULT_CHOICE}
              onChoice={(c) => setChoices((prev) => ({ ...prev, [pages[current].group.key]: c }))}
              query={q}
            />
            <PageNav count={pages.length} current={current} onPage={goToPage} />
          </>
        )}
      </main>
    </>
  )
}
