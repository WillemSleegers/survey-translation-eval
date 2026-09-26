import { useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import { items, surveys, languageName, hasPlaceholder, PLACEHOLDER, type Item } from '@/corpus'
import ItemCard from '@/ItemCard'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Separator } from '@/components/ui/separator'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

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

const allLanguages = new Set(Object.values(surveys).map((s) => s.language))

const searchText = (item: Item) =>
  [
    item.item_id,
    item.question_text,
    item.topic,
    item.instructions,
    item.translator_guidance,
    ...item.response_options,
    ...item.translations.flatMap((t) => [t.item_id, t.question_text, ...t.response_options]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

const stats = [
  { label: 'Source items', value: items.length },
  { label: 'Translations', value: items.reduce((n, i) => n + i.translations.length, 0) },
  { label: 'Fieldings', value: Object.keys(surveys).length },
  { label: 'Languages', value: allLanguages.size },
]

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

  const translationCount = visible.reduce((n, i) => n + i.translations.length, 0)
  const unresolved = items.filter((i) => hasPlaceholder(i.question_text)).length

  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto max-w-6xl px-4 pt-8 pb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Survey Translation Corpus</h1>
          <p className="mt-1.5 max-w-prose text-muted-foreground">
            Source questions and their fielded translations, side by side. Response options are
            aligned by position so a shifted or missing option is visible at a glance.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <Card key={s.label} size="sm">
                <CardHeader>
                  <CardDescription>{s.label}</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">{s.value}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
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
          <div className="flex flex-col gap-4">
            {visible.map((item) => (
              <ItemCard key={item.item_id} item={item} resolve={resolve} />
            ))}
          </div>
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-8 text-sm text-muted-foreground">
        <Separator className="mb-6" />
        <p>
          Text is sourced from real questionnaires but is not necessarily verbatim — see each
          program's <code className="font-mono">issues.md</code> for known departures.
        </p>
      </footer>
    </>
  )
}
