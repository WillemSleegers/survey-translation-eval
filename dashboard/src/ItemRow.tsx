import { type ReactNode } from 'react'
import { type Pair } from '@/corpus'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

// Source and target columns, shared by question and options so the two languages line up
// at every width.
const grid = 'grid grid-cols-2 gap-x-4 hyphens-auto sm:gap-x-6'
const span = 'col-span-2 grid grid-cols-subgrid'

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return text
  // A capturing split puts the matches at odd indices.
  return text.split(new RegExp(`(${escapeRegExp(query)})`, 'gi')).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded-sm bg-yellow-200 text-inherit dark:bg-yellow-500/40">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

// The source's placeholders come filled in from the target fielding (see pairs.json).
// Mark the fills, so they can't be mistaken for source wording. Odd indices of the
// capturing split are the fills.
function SourceText({
  text,
  placeholders = {},
  query,
}: {
  text: string
  placeholders?: Record<string, string>
  query: string
}) {
  const fills = Object.entries(placeholders)
  if (fills.length === 0) return <Highlight text={text} query={query} />
  // A fill that starts a sentence is capitalised, so match its first letter either way.
  const pattern = fills
    .map(([, fill]) => `[${fill[0].toLowerCase()}${fill[0].toUpperCase()}]${escapeRegExp(fill.slice(1))}`)
    .join('|')
  const placeholderFor = (fill: string) =>
    fills.find(([, f]) => f.toLowerCase() === fill.toLowerCase())?.[0]
  return text.split(new RegExp(`(${pattern})`)).map((part, i) =>
    i % 2 === 0 ? (
      <Highlight key={i} text={part} query={query} />
    ) : (
      <Tooltip key={i}>
        <TooltipTrigger asChild>
          <span className="underline decoration-dotted underline-offset-4">
            <Highlight text={part} query={query} />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          Fills in <code className="font-mono">{placeholderFor(part)}</code>
        </TooltipContent>
      </Tooltip>
    ),
  )
}

function Heading({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h4
      className={cn(
        'col-span-2 mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
        className,
      )}
    >
      {children}
    </h4>
  )
}

const Missing = () => <em className="text-muted-foreground">missing</em>

export default function ItemRow({ pair, query }: { pair: Pair; query: string }) {
  const { source: item, translation, faithful, placeholders } = pair
  const source = item.response_options
  const target = translation.response_options
  const rows = Math.max(source.length, target.length)
  const mismatch = source.length !== target.length
  // lang lets screen readers switch pronunciation and the browser hyphenate correctly.
  const sourceLang = item.language
  const targetLang = translation.language

  return (
    <article className="py-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <code className="font-mono text-sm font-semibold">
          <Highlight text={item.item_id} query={query} />
        </code>
        {pair.topic && (
          <Badge variant="secondary">
            <Highlight text={pair.topic} query={query} />
          </Badge>
        )}
        {translation.adapted && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline">adapted</Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-sm">{translation.notes}</TooltipContent>
          </Tooltip>
        )}
      </div>

      <div className={grid}>
        <Heading>Question</Heading>
        {(item.stem || translation.stem) && (
          <div className={cn(span, 'mb-2 text-sm text-muted-foreground')}>
            <p lang={sourceLang}>
              {item.stem ? (
                <SourceText text={item.stem} placeholders={placeholders} query={query} />
              ) : (
                <Missing />
              )}
            </p>
            <p lang={targetLang}>
              {translation.stem ? <Highlight text={translation.stem} query={query} /> : <Missing />}
            </p>
          </div>
        )}
        <div className={span}>
          <p lang={sourceLang}>
            <SourceText text={item.question_text} placeholders={placeholders} query={query} />
          </p>
          <p lang={targetLang}>
            <Highlight text={translation.question_text} query={query} />
          </p>
        </div>

        <Heading className="mt-5">
          Response options
          {mismatch && <Badge variant="destructive">option counts differ</Badge>}
        </Heading>
        {rows === 0 ? (
          <p className="col-span-2 text-sm text-muted-foreground">Open answer</p>
        ) : (
          Array.from({ length: rows }, (_, i) => {
            const orphan = source[i] === undefined || target[i] === undefined
            return (
              <div
                key={i}
                className={cn(span, 'border-t py-1.5 text-sm', orphan && 'bg-destructive/10')}
              >
                <span lang={sourceLang}>
                  {source[i] === undefined ? (
                    <Missing />
                  ) : (
                    <Highlight text={source[i]} query={query} />
                  )}
                </span>
                <span lang={targetLang}>
                  {target[i] === undefined ? (
                    <Missing />
                  ) : (
                    <Highlight text={target[i]} query={query} />
                  )}
                </span>
              </div>
            )
          })
        )}

        {faithful && (
          <>
            <Heading className="mt-5">Faithful version, corpus-authored</Heading>
            <div className={cn(span, 'mb-2')}>
              <span />
              <div lang={targetLang} className="space-y-2">
                {faithful.stem && (
                  <p className="text-sm text-muted-foreground">
                    <Highlight text={faithful.stem} query={query} />
                  </p>
                )}
                <p>
                  <Highlight text={faithful.question_text} query={query} />
                </p>
              </div>
            </div>
            {faithful.response_options.map((option, i) => (
              <div key={i} className={cn(span, 'border-t py-1.5 text-sm')}>
                <span lang={sourceLang}>
                  {source[i] === undefined ? <Missing /> : <Highlight text={source[i]} query={query} />}
                </span>
                <span lang={targetLang}>
                  <Highlight text={option} query={query} />
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </article>
  )
}
