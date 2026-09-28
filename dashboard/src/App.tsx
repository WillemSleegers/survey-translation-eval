import { useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import { pairs, surveys, languageName, type Pair, type Survey } from '@/corpus'
import ItemRow from '@/ItemRow'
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
  [...new Set(pairs.map((p) => p.topic).filter((t): t is string => Boolean(t)))].sort()

// Surveys that items are sourced from — these drive the filter and the grouping.
const collectSourceSurveys = () =>
  [...new Set(pairs.map((p) => p.source.survey_id))]
    .map((id) => surveys[id])
    .filter((s): s is Survey => Boolean(s))
    .sort((a, b) => a.round.localeCompare(b.round))

// Languages that appear as a translation target — these drive the filter.
const collectTargetLanguages = () =>
  [...new Set(pairs.map((p) => p.translation.language))].sort()

const searchText = ({ source, translation, variable, topic }: Pair) =>
  [
    source.item_id,
    variable,
    source.stem,
    source.question_text,
    topic,
    ...source.response_options,
    translation.item_id,
    translation.stem,
    translation.question_text,
    ...translation.response_options,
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

// One group per source → target fielding, so links and round live in a single header.
const groupByFielding = (list: Pair[]) => {
  const groups = new Map<string, Group>()
  for (const pair of list) {
    const key = `${pair.source.survey_id}>${pair.translation.survey_id}`
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        source: surveys[pair.source.survey_id],
        target: surveys[pair.translation.survey_id],
        pairs: [],
      }
      groups.set(key, group)
    }
    group.pairs.push(pair)
  }
  return [...groups.values()]
}

function FieldingHeader({ source, target }: { source?: Survey; target?: Survey }) {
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
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="flex items-baseline gap-3 text-xl font-semibold tracking-tight">
        {source?.round}
        <span className="text-base font-normal text-muted-foreground">
          {languageName(source?.language ?? '')} to {languageName(target?.language ?? '')}
        </span>
      </h2>
      <p className="flex gap-4 text-sm text-muted-foreground">
        {link(source, 'source PDF')}
        {link(target, 'translation PDF')}
      </p>
    </div>
  )
}

export default function App() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [language, setLanguage] = useState('all')
  const [survey, setSurvey] = useState('all')

  const topics = useMemo(collectTopics, [])
  const languages = useMemo(collectTargetLanguages, [])
  const sourceSurveys = useMemo(collectSourceSurveys, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return pairs
      .filter((p) => language === 'all' || p.translation.language === language)
      .filter((p) => survey === 'all' || p.source.survey_id === survey)
      .filter((p) => topic === 'all' || p.topic === topic)
      .filter((p) => !q || searchText(p).includes(q))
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

      <main className="mx-auto max-w-6xl px-4">
        <p className="mt-5 text-sm text-muted-foreground empty:hidden" aria-live="polite">
          {filtered && `${visible.length} of ${pairs.length} items`}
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
          <div className="flex flex-col gap-8 pt-8 pb-10">
            {groups.map((group) => (
              <section key={group.key}>
                <FieldingHeader source={group.source} target={group.target} />
                <div className="divide-y border-y">
                  {group.pairs.map((pair) => (
                    <ItemRow key={pair.translation.item_id} pair={pair} query={q} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
