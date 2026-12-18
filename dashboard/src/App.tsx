import {
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { ChevronLeft, ChevronRight, Download, SearchX, SlidersHorizontal } from 'lucide-react'
import {
  items,
  surveys,
  versions,
  briefFor,
  isOwn,
  runs,
  languageName,
  runLanguage,
  runLabel,
  isRunVersion,
  runOf,
  inRun,
  versionTexts,
  type Item,
  type Pair,
  type Run,
  type RunVersion,
  type Survey,
  type Texts,
  type Version,
  type VersionId,
} from '@/corpus'
import QuestionCard, { type Column } from '@/QuestionCard'
import { pairGroups } from '@/pairs'
import Docs from '@/Docs'
import Runs from '@/Runs'
import { ThemeToggle } from '@/theme'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Card, CardContent } from '@/components/ui/card'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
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

// The topics of one survey's items — these drive the filter.
const collectTopics = (surveyId: string) =>
  [
    ...new Set(
      items
        .filter((i) => i.survey_id === surveyId)
        .map((i) => i.topic)
        .filter((t): t is string => Boolean(t)),
    ),
  ].sort()

// Surveys that items are sourced from — these drive the filter and the grouping.
const collectSourceSurveys = () =>
  [...new Set(items.map((i) => i.survey_id))]
    .map((id) => surveys[id])
    .filter((s): s is Survey => Boolean(s))
    .sort((a, b) => a.title.localeCompare(b.title))

// The filters keep one width, whatever is selected, so the header doesn't shift; a long
// topic is cut off instead.
const FILTER_TRIGGER = 'w-56 bg-background *:data-[slot=select-value]:min-w-0'

// Languages one survey's items are translated into — these drive the filter.
const collectTargetLanguages = (surveyId: string) => {
  const codes = new Set<string>()
  for (const item of items.filter((i) => i.survey_id === surveyId)) {
    for (const t of item.translations) {
      const version = versions[t.version_id]
      if (version) codes.add(version.language)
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
    item.instructions,
    item.topic,
    ...(item.response_options ?? []),
    ...item.translations.flatMap((t) => [
      t.item_id,
      t.stem,
      t.question_text,
      t.text,
      t.instructions,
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

// The pairs of one version: its survey, and the version translated into
type Group = {
  key: string
  survey?: Survey
  target?: Version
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

// The docs and runs views are at #docs and #runs, so they can be linked and survive a
// reload.
type View = 'corpus' | 'docs' | 'runs'
const viewFromHash = (): View =>
  window.location.hash === '#docs' ? 'docs' : window.location.hash === '#runs' ? 'runs' : 'corpus'

function useView() {
  const [view, setView] = useState(viewFromHash)
  useEffect(() => {
    const onHashChange = () => {
      setView(viewFromHash())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return view
}

// The own survey's translation was never fielded: it is the reference.
const translationName = (version: VersionId, survey?: Survey) =>
  version === 'fielded' && isOwn(survey) ? 'reference' : version

const versionLabel = (version: VersionId, { survey, target }: Group) =>
  isRunVersion(version)
    ? runLabel(runOf(version))
    : version === 'source'
      ? `${languageName(survey?.source_language ?? '')} source`
      : `${languageName(target?.language ?? '')} ${translationName(version, survey)}`

const versionLang = (version: VersionId, { survey, target }: Group) =>
  isRunVersion(version)
    ? runLanguage(runOf(version))
    : version === 'source'
      ? survey?.source_language
      : target?.language

// The versions a fielding's columns can show: its own, plus every run that translated it.
const groupVersions = (group: Group): VersionId[] => [
  'source',
  'fielded',
  ...(group.pairs.some((p) => p.translation.faithful) ? (['faithful'] as const) : []),
  ...Object.keys(runs)
    .sort()
    .map((id): RunVersion => `run:${id}`)
    .filter((v) => group.pairs.some((p) => inRun(p, v))),
]

// One group per version translated into.
const groupByVersion = (list: Item[]) => {
  const groups = new Map<string, Group>()
  for (const item of list) {
    for (const translation of item.translations) {
      const key = translation.version_id
      let group = groups.get(key)
      if (!group) {
        group = {
          key,
          survey: surveys[item.survey_id],
          target: versions[translation.version_id],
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
  group,
}: {
  value: VersionId
  versions: VersionId[]
  label: string
  onChange: (version: VersionId) => void
  group: Group
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as VersionId)}>
      <SelectTrigger aria-label={label} className="min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {versions.map((v) => (
            <SelectItem key={v} value={v}>
              {versionLabel(v, group)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

// Save a version's pairs (see pairs.ts) as <version_id>_pairs.json
const downloadPairs = (versionId: string) => {
  const blob = new Blob([JSON.stringify(pairGroups.get(versionId), null, 2) + '\n'], {
    type: 'application/json',
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${versionId}_pairs.json`
  link.click()
  URL.revokeObjectURL(link.href)
}

// The word diff applies to two columns in the same language, whatever its region (a run
// into en against the en-GB source).
const sameLanguage = ({ left, right }: Choice, group: Group) => {
  const language = (version: VersionId) => versionLang(version, group)?.split('-')[0]
  return language(left) === language(right)
}

// The page title: the survey's title above the block title, with on the right the switch
// for the word diff (with both columns in the same language), the download of the version's
// pairs and the previous and next block.
function BlockHeader({
  page: { group, block },
  current,
  count,
  onPage,
  diff,
  onDiff,
}: {
  page: Page
  current: number
  count: number
  onPage: (page: number) => void
  diff?: boolean
  onDiff: (diff: boolean) => void
}) {
  const survey = group.survey
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium text-primary">{survey?.title}</p>
        <h2 className="text-2xl font-semibold tracking-tight text-balance">
          {survey?.blocks.find((b) => b.block_id === block)?.title ?? block}
        </h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {diff !== undefined && (
          <label className="mr-2 flex cursor-pointer items-center gap-2 text-sm">
            <Switch checked={diff} onCheckedChange={onDiff} />
            Show differences
          </label>
        )}
        <Button
          variant="outline"
          size="icon"
          aria-label="Download pairs"
          onClick={() => downloadPairs(group.key)}
        >
          <Download />
        </Button>
        <ButtonGroup>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous block"
            disabled={current === 0}
            onClick={() => onPage(current - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next block"
            disabled={current === count - 1}
            onClick={() => onPage(current + 1)}
          >
            <ChevronRight />
          </Button>
        </ButtonGroup>
      </div>
    </div>
  )
}

// What each kind of context gives, in short; the Docs page has the full explanations.
const contextKindNames: Record<string, string> = {
  preceding: 'the elements just before the item',
  block: 'the other elements of the item’s block',
  page: 'the other elements on the item’s page',
  memory: 'the block’s earlier items with the run’s translations of them',
  guidance: 'the item’s notes on meaning',
  item: 'the item’s other parts, untranslated',
  translated: 'the item’s parts translated so far',
}

// How a run was set up: the model and its settings. The prompts it sent are in the cards'
// prompt dialogs.
function RunSettings({ run }: { run: Run }) {
  const [from, to] = run.direction.split('-')
  const kinds = [run.context ?? []].flat().filter((kind) => kind !== 'none')
  // Runs from before unit was a setting: those with a prompt per part went part by part.
  const byPart = (run.unit ?? (run.part_prompt ? 'part' : 'item')) === 'part'
  const settings: { label: string; value: ReactNode; note?: string }[] = [
    { label: 'Direction', value: `${languageName(from)} → ${languageName(to)}` },
    {
      label: 'Unit',
      value: byPart ? 'Part by part' : 'Whole item',
      note: byPart
        ? 'The stem, question, instructions and response options each in their own request.'
        : 'The whole item in one request.',
    },
    {
      label: 'Context',
      value: kinds.length ? (
        <ul className="list-disc pl-4">
          {kinds.map((kind) => (
            <li key={kind}>
              <span className="font-medium">{kind}</span>
              {contextKindNames[kind] && `: ${contextKindNames[kind]}`}
            </li>
          ))}
        </ul>
      ) : (
        'None'
      ),
      note: kinds.length ? 'Shown in the prompt before the text to translate.' : undefined,
    },
    ...(byPart
      ? [
          {
            label: 'Reuse',
            value: run.reuse ? 'Yes' : 'No',
            note: 'Whether a stem, question or response options translated before in the run got that translation again.',
          },
        ]
      : []),
    {
      label: 'Checks',
      value: run.checks ? 'Yes' : 'No',
      note: 'Whether each translation was checked for problems and, with problems, retried once.',
    },
    ...Object.entries(run.params).map(([name, value]) => ({
      label: name === 'temperature' ? 'Temperature' : name,
      value: String(value),
    })),
    ...Object.entries(run.api_args ?? {}).map(([name, value]) => ({
      label: name === 'reasoning_effort' ? 'Reasoning effort' : name,
      value: String(value),
      note: name === 'reasoning_effort' && value === 'none' ? 'Thinking off.' : undefined,
    })),
  ]
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Run settings">
          <SlidersHorizontal />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-md max-w-[calc(100vw-2rem)]">
        <PopoverHeader>
          <PopoverTitle>{run.model}</PopoverTitle>
          <PopoverDescription>
            Run {run.date} with {run.provider}
          </PopoverDescription>
        </PopoverHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {settings.map(({ label, value, note }) => (
            <div key={label} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                {value}
                {note && <p className="text-muted-foreground text-xs">{note}</p>}
              </dd>
            </div>
          ))}
        </dl>
        <a href="#docs" className="text-muted-foreground text-xs underline underline-offset-4">
          What the settings do, in the Docs
        </a>
      </PopoverContent>
    </Popover>
  )
}

// Column headers for the cards of a fielding. They line up with the two columns of the cards.
function ColumnPickers({
  group,
  versions,
  choice,
  onChoice,
}: {
  group: Group
  versions: VersionId[]
  choice: Choice
  onChoice: (choice: Choice) => void
}) {
  return (
    <Card>
      {/* Split like the cards' content; the selects meet at the divider. */}
      <CardContent className="grid grid-cols-2 max-md:flex max-md:flex-wrap max-md:gap-2">
        <div className="flex justify-end gap-2 pr-4 max-md:pr-0">
          {isRunVersion(choice.left) && <RunSettings run={runOf(choice.left)} />}
          <VersionSelect
            label="Left column"
            value={choice.left}
            versions={versions}
            onChange={(left) => onChoice({ ...choice, left })}
            group={group}
          />
        </div>
        <div className="flex min-w-0 gap-2 border-l pl-4 max-md:border-l-0 max-md:pl-0">
          <VersionSelect
            label="Right column"
            value={choice.right}
            versions={versions}
            onChange={(right) => onChoice({ ...choice, right })}
            group={group}
          />
          {/* At the right edge, above the cards' prompt buttons */}
          {isRunVersion(choice.right) && (
            <div className="ml-auto">
              <RunSettings run={runOf(choice.right)} />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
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
  page: { group, pairs },
  choice,
  onChoice,
  query,
  diff,
}: {
  page: Page
  choice: Choice
  onChoice: (choice: Choice) => void
  query: string
  // Mark the differences between the columns (they are in the same language)
  diff: boolean
}) {
  const versions = groupVersions(group)
  const column = (version: VersionId): Column => ({
    version,
    label: versionLabel(version, group),
    lang: versionLang(version, group),
  })
  return (
    <section className="flex flex-col gap-6">
      <ColumnPickers
        group={group}
        versions={versions}
        choice={choice}
        onChoice={onChoice}
      />
      <div className="flex flex-col gap-4">
        {splitByUnit(pairs, [choice.left, choice.right]).map((unit) => (
          <QuestionCard
            key={unit[0].translation.item_id}
            pairs={unit}
            columns={[column(choice.left), column(choice.right)]}
            placeholders={briefFor(group.target)?.placeholders}
            query={query}
            diff={diff}
          />
        ))}
      </div>
    </section>
  )
}

export default function App() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [language, setLanguage] = useState('all')
  const sourceSurveys = useMemo(collectSourceSurveys, [])
  // One survey at a time: each page shows one of its versions anyway
  const [survey, setSurvey] = useState(() => sourceSurveys[0]?.survey_id ?? '')
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [page, setPage] = useState(0)
  const [diff, setDiff] = useState(true)
  const view = useView()
  useLinkedHover()

  const topics = useMemo(() => collectTopics(survey), [survey])
  const languages = useMemo(() => collectTargetLanguages(survey), [survey])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .map((item) => ({
        ...item,
        translations: item.translations.filter(
          (t) => language === 'all' || versions[t.version_id]?.language === language,
        ),
      }))
      .filter((item) => item.survey_id === survey)
      .filter((item) => topic === 'all' || item.topic === topic)
      .filter((item) => item.translations.length > 0)
      .filter((item) => !q || searchText(item).includes(q))
  }, [query, survey, topic, language])

  const pages = useMemo(() => paginate(groupByVersion(visible)), [visible])
  const q = query.trim()
  const current = Math.min(page, pages.length - 1)
  const choice = (pages[current] && choices[pages[current].group.key]) ?? DEFAULT_CHOICE
  const comparable = pages[current] ? sameLanguage(choice, pages[current].group) : false

  // Changing a filter starts again at the first page.
  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      setPage(0)
    }
  // Another survey has other topics and languages: show all of them again
  const chooseSurvey = (value: string) => {
    filter(setSurvey)(value)
    setTopic('all')
    setLanguage('all')
  }
  const goToPage = (next: number) => {
    setPage(next)
    window.scrollTo({ top: 0 })
  }

  // From the runs page: the item a run translated as input_id, found by searching for it,
  // with the run in the right column and its reference in the left
  const openItem = (runId: string, inputId: string) => {
    for (const group of pairGroups.values()) {
      const pair = group.pairs.find((p) => p.source_id === inputId || p.target_id === inputId)
      if (!pair) continue
      // The reference: the fielded translation, its faithful version where adapted, or the source
      const left: VersionId =
        pair.source_id !== inputId ? 'source' : pair.adapted ? 'faithful' : 'fielded'
      setChoices((prev) => ({ ...prev, [group.version_id]: { left, right: `run:${runId}` } }))
      setSurvey(group.survey_id)
      break
    }
    setQuery(inputId)
    setTopic('all')
    setLanguage('all')
    setPage(0)
    window.location.hash = ''
  }

  return (
    <>
      <header>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <h1 className="mr-2 font-semibold tracking-tight">Survey Translation Corpus</h1>
          {view !== 'corpus' ? (
            <Button variant="outline" className="ml-auto" asChild>
              <a href="#">Corpus</a>
            </Button>
          ) : (
            <>
              <Input
                type="search"
                className="min-w-0 flex-[1_1_260px] bg-background"
                placeholder="Search question text, options, item IDs…"
                aria-label="Search"
                value={query}
                onChange={(e) => filter(setQuery)(e.target.value)}
              />
              <Select value={survey} onValueChange={chooseSurvey}>
                <SelectTrigger aria-label="Survey" className={FILTER_TRIGGER}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {sourceSurveys.map((s) => (
                      <SelectItem key={s.survey_id} value={s.survey_id}>
                        {s.title}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={topic} onValueChange={filter(setTopic)}>
                <SelectTrigger
                  aria-label="Topic"
                  title={topic === 'all' ? undefined : topic}
                  className={FILTER_TRIGGER}
                >
                  <SelectValue>
                    <span className="truncate">{topic === 'all' ? 'All topics' : topic}</span>
                  </SelectValue>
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
                <SelectTrigger aria-label="Translated into" className={FILTER_TRIGGER}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All translations</SelectItem>
                    {languages.map((code) => (
                      <SelectItem key={code} value={code}>
                        {languageName(code)} translations
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Button variant="outline" asChild>
                <a href="#runs">Runs</a>
              </Button>
              <Button variant="outline" asChild>
                <a href="#docs">Docs</a>
              </Button>
            </>
          )}
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 pb-12">
        {view === 'docs' ? (
          <Docs />
        ) : view === 'runs' ? (
          <Runs onOpen={openItem} />
        ) : visible.length === 0 ? (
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
            <BlockHeader
              page={pages[current]}
              current={current}
              count={pages.length}
              onPage={goToPage}
              diff={comparable ? diff : undefined}
              onDiff={setDiff}
            />
            <BlockPage
              page={pages[current]}
              choice={choice}
              onChoice={(c) => setChoices((prev) => ({ ...prev, [pages[current].group.key]: c }))}
              query={q}
              diff={comparable && diff}
            />
            <PageNav count={pages.length} current={current} onPage={goToPage} />
          </>
        )}
      </main>
    </>
  )
}
