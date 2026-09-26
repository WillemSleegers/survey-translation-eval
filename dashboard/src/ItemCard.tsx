import { Fragment, type ReactNode } from 'react'
import { CircleHelp, Lightbulb } from 'lucide-react'
import {
  surveys,
  languageName,
  resolvePlaceholders,
  hasPlaceholder,
  PLACEHOLDER,
  type Item,
} from '@/corpus'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const cols = 'grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-6'

function Placeholder({ text }: { text: string }) {
  const parts = text.split(PLACEHOLDER)
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && <Badge variant="secondary">{PLACEHOLDER}</Badge>}
    </Fragment>
  ))
}

function Hint({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger aria-label="More info">
        <CircleHelp className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{text}</TooltipContent>
    </Tooltip>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h4>
  )
}

const Missing = () => <em className="text-muted-foreground">missing</em>

function Options({
  source,
  target,
  sourceLabel,
  targetLabel,
}: {
  source: string[]
  target: string[]
  sourceLabel: string
  targetLabel: string
}) {
  const rows = Math.max(source.length, target.length)
  if (rows === 0) return <p className="text-muted-foreground">Open answer — no response options.</p>

  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">#</TableHead>
          <TableHead>{sourceLabel}</TableHead>
          <TableHead>{targetLabel}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }, (_, i) => {
          const orphan = source[i] === undefined || target[i] === undefined
          return (
            <TableRow key={i} className={orphan ? 'bg-destructive/10 hover:bg-destructive/15' : ''}>
              <TableCell className="text-muted-foreground tabular-nums">{i + 1}</TableCell>
              <TableCell className="whitespace-normal">{source[i] ?? <Missing />}</TableCell>
              <TableCell className="whitespace-normal">{target[i] ?? <Missing />}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function Row({
  label,
  source,
  target,
  hint,
}: {
  label: string
  source?: ReactNode
  target?: ReactNode
  hint?: string
}) {
  if (!source && !target) return null
  const dash = <span className="text-muted-foreground">—</span>
  return (
    <div>
      <Heading>
        {label}
        {hint && <Hint text={hint} />}
      </Heading>
      <div className={cols}>
        <div>{source || dash}</div>
        <div>{target || dash}</div>
      </div>
    </div>
  )
}

function SourceLink({ id, url }: { id: string; url?: string }) {
  return (
    <span>
      <code className="font-mono">{id}</code>{' '}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          source PDF
        </a>
      )}
    </span>
  )
}

export default function ItemCard({ item, resolve }: { item: Item; resolve: boolean }) {
  const sourceSurvey = surveys[item.survey_id]
  const sourceLanguage = languageName(sourceSurvey?.language ?? '')

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <code className="font-mono text-sm">{item.item_id}</code>
          {item.topic && <Badge variant="outline">{item.topic}</Badge>}
        </CardTitle>
        <CardAction className="text-xs text-muted-foreground">
          {sourceSurvey?.round} · {item.program.toUpperCase()}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {item.translations.map((translation, index) => {
          const targetSurvey = surveys[translation.survey_id]
          const targetLanguage = languageName(targetSurvey?.language ?? '')
          const sourceText = resolve
            ? resolvePlaceholders(item.question_text, targetSurvey)
            : item.question_text
          const mismatch = item.response_options.length !== translation.response_options.length

          return (
            <section key={translation.item_id} className="flex flex-col gap-5">
              {index > 0 && <Separator />}

              <div className={cols}>
                <h3 className="text-sm font-semibold">
                  {sourceLanguage}
                  <span className="ml-1.5 font-normal text-muted-foreground">source</span>
                </h3>
                <h3 className="text-sm font-semibold">
                  {targetLanguage}
                  {targetSurvey?.country && (
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {targetSurvey.country}
                    </span>
                  )}
                </h3>
              </div>

              <Row
                label="Question"
                source={hasPlaceholder(sourceText) ? <Placeholder text={sourceText} /> : sourceText}
                target={translation.question_text}
              />

              <div>
                <Heading>
                  Response options
                  {mismatch && <Badge variant="destructive">option counts differ</Badge>}
                </Heading>
                <Options
                  source={item.response_options}
                  target={translation.response_options}
                  sourceLabel={sourceLanguage}
                  targetLabel={targetLanguage}
                />
              </div>

              <Row
                label="Instructions"
                source={item.instructions}
                target={translation.instructions}
                hint="Administered text. Parallel across languages, so these are comparable."
              />

              {item.translator_guidance && (
                <Alert>
                  <Lightbulb />
                  <AlertTitle className="flex items-center gap-2">
                    Translator guidance
                    <Hint text="Source-only. The program's note on how the item should land in another language — never a comparison target." />
                  </AlertTitle>
                  <AlertDescription>{item.translator_guidance}</AlertDescription>
                </Alert>
              )}

              <div className={`${cols} border-t pt-3 text-xs text-muted-foreground`}>
                <SourceLink id={item.item_id} url={sourceSurvey?.source_url} />
                <SourceLink id={translation.item_id} url={targetSurvey?.source_url} />
              </div>
            </section>
          )
        })}
      </CardContent>
    </Card>
  )
}
