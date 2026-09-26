import { useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import {
  items,
  surveys,
  languageName,
  hasPlaceholder,
  PLACEHOLDER,
  type Item,
  type Survey,
  type Translation,
} from '@/corpus'
import ItemCard from '@/ItemCard'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

const collectTopics = () =>
  [...new Set(items.map((i) => i.topic).filter((t): t is string => Boolean(t)))].sort()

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
    item.question_text,
    item.topic,
    ...item.response_options,
    ...item.translations.flatMap((t) => [t.item_id, t.question_text, ...t.response_options]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

type Group = {
  key: string
  source?: Survey
  target?: Survey
  pairs: { item: Item; translation: Translation }[]
}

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
  const targetLabel = [languageName(target?.language ?? ''), target?.country]
    .filter(Boolean)
    .join(', ')
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-lg font-semibold">
        {source?.program.toUpperCase()} {source?.round} · {languageName(source?.language ?? '')} →{' '}
        {targetLabel}
      </h2>
      <p className="text-sm text-muted-foreground">
        {link(source, 'source PDF')} · {link(target, 'translation PDF')}
      </p>
    </div>
  )
}

export default function App() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [language, setLanguage] = useState('all')
  const [resolve, setResolve] = useState(true)

  const topics = useMemo(collectTopics, [])
  const languages = useMemo(collectTargetLanguages, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .map((item) => ({
        ...item,
        translations: item.translations.filter(
          (t) => language === 'all' || surveys[t.survey_id]?.language === language,
        ),
      }))
      .filter((item) => topic === 'all' || item.topic === topic)
      .filter((item) => item.translations.length > 0)
      .filter((item) => !q || searchText(item).includes(q))
  }, [query, topic, language])

  const groups = useMemo(() => groupByFielding(visible), [visible])
  const translationCount = visible.reduce((n, i) => n + i.translations.length, 0)
  const unresolved = items.filter((i) => hasPlaceholder(i.question_text)).length

  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto max-w-6xl px-4 py-6">
          <h1 className="text-2xl font-semibold tracking-tight">Survey Translation Corpus</h1>
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Input
            type="search"
            className="min-w-0 flex-[1_1_260px]"
            placeholder="Search question text, options, item IDs…"
            aria-label="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select value={topic} onValueChange={setTopic}>
            <SelectTrigger aria-label="Topic">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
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
            <SelectContent>
              <SelectItem value="all">All languages</SelectItem>
              {languages.map((code) => (
                <SelectItem key={code} value={code}>
                  {languageName(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div
            className="flex items-center gap-2"
            title={`Substitute ${PLACEHOLDER} using the target fielding's country_name`}
          >
            <Switch id="resolve" checked={resolve} onCheckedChange={setResolve} />
            <Label htmlFor="resolve">Resolve placeholders</Label>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4">
        <p className="mt-5 mb-4 text-sm text-muted-foreground">
          Showing <strong className="text-foreground">{visible.length}</strong> of {items.length}{' '}
          source items, <strong className="text-foreground">{translationCount}</strong> translation
          {translationCount === 1 ? '' : 's'}.
          {unresolved > 0 && (
            <>
              {' '}
              {unresolved} source item{unresolved === 1 ? '' : 's'} contain a{' '}
              <code className="font-mono">{PLACEHOLDER}</code> placeholder.
            </>
          )}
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
          <div className="flex flex-col gap-10 pb-10">
            {groups.map((group) => (
              <section key={group.key}>
                <FieldingHeader source={group.source} target={group.target} />
                <div className="flex flex-col gap-4">
                  {group.pairs.map(({ item, translation }) => (
                    <ItemCard
                      key={translation.item_id}
                      item={item}
                      translation={translation}
                      targetSurvey={group.target}
                      resolve={resolve}
                    />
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
