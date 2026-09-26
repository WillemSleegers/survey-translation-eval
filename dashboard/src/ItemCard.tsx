import { Fragment, type ReactNode } from 'react'
import {
  resolvePlaceholders,
  hasPlaceholder,
  PLACEHOLDER,
  type Item,
  type Survey,
  type Translation,
} from '@/corpus'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'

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

function Heading({ children }: { children: ReactNode }) {
  return (
    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h4>
  )
}

const Missing = () => <em className="text-muted-foreground">missing</em>

function Options({ source, target }: { source: string[]; target: string[] }) {
  const rows = Math.max(source.length, target.length)
  if (rows === 0) return <p className="text-muted-foreground">Open answer</p>

  return (
    <Table className="table-fixed">
      <TableBody>
        {Array.from({ length: rows }, (_, i) => {
          const orphan = source[i] === undefined || target[i] === undefined
          return (
            <TableRow key={i} className={orphan ? 'bg-destructive/10 hover:bg-destructive/15' : ''}>
              <TableCell className="w-10 text-muted-foreground tabular-nums">{i + 1}</TableCell>
              <TableCell className="whitespace-normal">{source[i] ?? <Missing />}</TableCell>
              <TableCell className="whitespace-normal">{target[i] ?? <Missing />}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

export default function ItemCard({
  item,
  translation,
  targetSurvey,
  resolve,
}: {
  item: Item
  translation: Translation
  targetSurvey?: Survey
  resolve: boolean
}) {
  const sourceText = resolve
    ? resolvePlaceholders(item.question_text, targetSurvey)
    : item.question_text
  const mismatch = item.response_options.length !== translation.response_options.length

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <code className="font-mono text-sm">{item.item_id}</code>
          {item.topic && <Badge variant="outline">{item.topic}</Badge>}
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <div>
          <Heading>Question</Heading>
          <div className={cols}>
            <div>{hasPlaceholder(sourceText) ? <Placeholder text={sourceText} /> : sourceText}</div>
            <div>{translation.question_text}</div>
          </div>
        </div>

        <div>
          <Heading>
            Response options
            {mismatch && <Badge variant="destructive">option counts differ</Badge>}
          </Heading>
          <Options source={item.response_options} target={translation.response_options} />
        </div>
      </CardContent>
    </Card>
  )
}
