import { Fragment, type CSSProperties, type ReactNode } from 'react'
import {
  isRunVersion,
  versionTexts,
  type Pair,
  type Texts,
  type VersionId,
} from '@/corpus'
import PromptDialog from '@/PromptDialog'
import { wordDiff, type Range } from '@/diff'
import { fillPieces, type FilledPiece } from '@/pairs'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

// One column of a card: the version it shows and that version's language. Source text gets
// its placeholders filled.
export type Column = { version: VersionId; label: string; lang?: string }

// A battery renders as a grid when its scale has at most GRID_MAX options and the option
// columns take at most GRID_MAX_EM (of ~37em per side on a wide screen), leaving room for the
// item text; otherwise as a list.
const GRID_MAX = 7
const GRID_MAX_EM = 22
// Option columns are at least --oc wide and fit their labels at ~0.56em per character plus
// their padding: the whole label when every label of the scale fits on one line within GRID_MAX_EM,
// otherwise the longest word, so labels wrap evenly between words but never overflow into the
// next column. COLUMN_MIN_EM is --oc on desktop (4rem in the 14px card text).
const COLUMN_MIN_EM = 4.5
const textWidth = (text: string) => text.length * 0.56 + 1.2
const scaleWidth = (widths: number[]) =>
  widths.reduce((sum, w) => sum + Math.max(w, COLUMN_MIN_EM), 0)
const columnWidths = (labels: string[]) => {
  const whole = labels.map(textWidth)
  if (scaleWidth(whole) <= GRID_MAX_EM) return whole
  return labels.map((label) => Math.max(0, ...label.split(/\s+/).map(textWidth)))
}
// Lists longer than this split into two columns.
const LIST_MAX = 12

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

// A field's text in pieces (see fillPieces): the source column's placeholders are filled in
// from the direction's brief (in the source language) and marked, so they can't be mistaken
// for source wording; a placeholder without a fill shows as its name. With a word diff, the
// words the other column's field doesn't have are marked (diff, ranges into the joined text).
function FieldText({
  pieces,
  marks,
  query,
}: {
  pieces: FilledPiece[]
  marks: Range[]
  query: string
}) {
  let offset = 0
  return pieces.map((piece, i) => {
    const start = offset
    offset += piece.text.length
    if (piece.placeholder && !piece.filled)
      return (
        <Badge key={i} variant="secondary">
          {piece.text}
        </Badge>
      )
    const content = <Marked text={piece.text} start={start} marks={marks} query={query} />
    if (!piece.placeholder) return <Fragment key={i}>{content}</Fragment>
    return (
      <Tooltip key={i}>
        <TooltipTrigger asChild>
          <span className="underline decoration-dotted underline-offset-4">{content}</span>
        </TooltipTrigger>
        <TooltipContent>
          Fills in <code className="font-mono">{piece.placeholder}</code>
        </TooltipContent>
      </Tooltip>
    )
  })
}

// A piece of text that starts at start in its field, with the parts of the diff's ranges
// that fall in it marked
function Marked({
  text,
  start,
  marks,
  query,
}: {
  text: string
  start: number
  marks: Range[]
  query: string
}) {
  const out: ReactNode[] = []
  let pos = 0
  for (const [from, to] of marks) {
    const s = Math.max(from - start, 0)
    const e = Math.min(to - start, text.length)
    if (e <= s) continue
    if (s > pos) out.push(<Highlight key={`t${pos}`} text={text.slice(pos, s)} query={query} />)
    out.push(
      <span key={`d${s}`} className="diff">
        <Highlight text={text.slice(s, e)} query={query} />
      </span>,
    )
    pos = e
  }
  if (pos < text.length) out.push(<Highlight key={`t${pos}`} text={text.slice(pos)} query={query} />)
  return out
}

// The card title: the item's number, a battery's shared prefix (D71 for D71.1–D71.3), or the
// range when the items are numbered separately (B6–B12).
const unitNumber = (pairs: Pair[]) => {
  const numbers = pairs.map((p) => p.item.question_number ?? '')
  if (numbers.length === 1) return numbers[0]
  const prefixes = new Set(numbers.map((n) => n.split('.')[0]))
  return numbers.every((n) => n.includes('.')) && prefixes.size === 1
    ? [...prefixes][0]
    : `${numbers[0]}–${numbers.at(-1)}`
}

type Marker = 'radio' | 'check' | 'box'

// Centred on the first line of the text next to it.
function Mark({ marker }: { marker: Marker }) {
  return (
    <span className="flex h-lh shrink-0 items-center">
      <span
        className={cn(
          'h-3.5 border-[1.5px] border-muted-foreground/70 bg-card',
          marker === 'radio' && 'w-3.5 rounded-full',
          marker === 'check' && 'w-3.5 rounded',
          marker === 'box' && 'w-12 rounded',
        )}
      />
    </span>
  )
}


// A row of the card: its left and right cell.
type Row = [ReactNode, ReactNode]

export default function QuestionCard({
  pairs,
  columns,
  placeholders,
  query,
  diff,
}: {
  pairs: Pair[]
  columns: [Column, Column]
  placeholders?: Record<string, string>
  query: string
  // Mark the words in which the two columns differ (columns in the same language)
  diff: boolean
}) {
  const [first] = pairs
  // Hover keys pair a row or option with its counterpart in the other column.
  const key = first.translation.item_id
  const texts = (pair: Pair, side: 0 | 1) => versionTexts(pair, columns[side].version)
  const otherSide = (side: 0 | 1) => (1 - side) as 0 | 1
  const pieces = (text: string, side: 0 | 1): FilledPiece[] =>
    columns[side].version === 'source' ? fillPieces(text, placeholders ?? {}) : [{ text }]
  // A field's text in a column; with the diff on, marked where other, the same field in the
  // other column, differs (all of it when the other column doesn't have the field)
  const render = (side: 0 | 1, text = '', other = '') => {
    const own = pieces(text, side)
    const joined = (ps: FilledPiece[]) => ps.map((p) => p.text).join('')
    const marks = diff && text ? wordDiff(joined(own), joined(pieces(other, otherSide(side))))[0] : []
    return <FieldText pieces={own} marks={marks} query={query} />
  }
  // A field of a pair in a column, against the same field in the other column
  const field = (side: 0 | 1, get: (t: Texts) => string | undefined, pair = first) =>
    render(side, get(texts(pair, side)), get(texts(pair, otherSide(side))))
  // The instructions under a question or intro, muted; one per line, as printed.
  const instructions = (t: Texts, side: 0 | 1) =>
    t.instructions && (
      <p data-k={`${key}:i`} className="mt-1 whitespace-pre-line text-pretty text-muted-foreground">
        {field(side, (t) => t.instructions)}
      </p>
    )
  const sides = (make: (side: 0 | 1) => ReactNode): Row => [make(0), make(1)]
  const both = (make: (t: Texts, side: 0 | 1) => ReactNode) =>
    sides((side) => make(texts(first, side), side))

  const options: [string[], string[]] = [
    texts(first, 0).response_options ?? [],
    texts(first, 1).response_options ?? [],
  ]
  const n = Math.max(options[0].length, options[1].length)
  const marker: Marker =
    first.item.answer_type === 'numeric'
      ? 'box'
      : /Up to \d+ answers/i.test(first.item.notes ?? '')
        ? 'check'
        : 'radio'

  const option = (side: 0 | 1, i: number) => {
    const text = options[side][i]
    if (text === undefined) return <span />
    return (
      <div data-k={`${key}:o${i}`} className="flex h-full gap-2.5 py-1">
        <Mark marker={marker} />
        <span>{render(side, text, options[otherSide(side)][i])}</span>
      </div>
    )
  }

  const optionRows = (): Row[] => {
    if (n === 0) return [[<Mark marker="box" />, <Mark marker="box" />]]
    if (n <= LIST_MAX)
      return Array.from({ length: n }, (_, i): Row => [option(0, i), option(1, i)])
    // Two columns: row i holds options i and i + half, in both languages.
    const half = Math.ceil(n / 2)
    return Array.from({ length: half }, (_, i) => sides((side) => (
      <div className="grid h-full grid-cols-2 gap-x-4">
        {option(side, i)}
        {i + half < n && option(side, i + half)}
      </div>
    )))
  }

  const rows: Row[] = []
  if (first.item.kind === 'intro') {
    rows.push(
      both((t, side) => (
        <>
          <p>{field(side, (t) => t.text)}</p>
          {instructions(t, side)}
        </>
      )),
    )
  } else if (first.item.stem) {
    rows.push(
      both((t, side) => (
        // The first item's instructions are the stem's.
        <>
          <p data-k={`${key}:stem`} className="-my-1 py-1 font-medium text-pretty">
            {field(side, (t) => t.stem)}
          </p>
          {instructions(t, side)}
        </>
      )),
    )
    const widths = options.map((opts) =>
      columnWidths(Array.from({ length: n }, (_, i) => opts[i] ?? '')),
    )
    const fits = widths.every((ws) => scaleWidth(ws) <= GRID_MAX_EM)
    if (n > 0 && n <= GRID_MAX && fits) {
      // A grid: the scale as column heads, one row of marks per item.
      const grid = 'grid h-full'
      // Per side, so the header and every row of that side share the same columns.
      const style = (side: 0 | 1): CSSProperties => ({
        gridTemplateColumns: `minmax(0, 1fr) ${widths[side].map((w) => `max(var(--oc), ${w.toFixed(2)}em)`).join(' ')}`,
      })
      rows.push(
        both((_, side) => (
          <div className={cn(grid, 'items-end')} style={style(side)}>
            <span />
            {Array.from({ length: n }, (_, i) => (
              // The cell's side padding holds the label's highlight, so it doesn't reach into
              // the next label.
              <span key={i} className="flex justify-center px-2 pb-1">
                <span data-k={`${key}:o${i}`} className="py-1 text-center leading-snug">
                  {options[side][i] !== undefined &&
                    render(side, options[side][i], options[otherSide(side)][i])}
                </span>
              </span>
            ))}
          </div>
        )),
      )
      for (const pair of pairs)
        rows.push(
          sides((side) => (
            // The line sits on a wrapper, so the row's rounded highlight doesn't bend it.
            <div className="h-full border-t py-1">
              <div
                data-k={`${pair.translation.item_id}:q`}
                className={cn(grid, 'items-center')}
                style={style(side)}
              >
                <span className="py-1 pr-2">
                  {field(side, (t) => t.question_text, pair)}
                </span>
                {Array.from({ length: n }, (_, i) => (
                  <span key={i} className="flex items-center justify-center">
                    <Mark marker={marker} />
                  </span>
                ))}
              </div>
            </div>
          )),
        )
    } else {
      // A long scale doesn't fit as columns: the items, then the scale as a list.
      pairs.forEach((pair, i) =>
        rows.push(
          sides((side) => (
            <div className={cn('h-full border-t py-1', i === pairs.length - 1 && 'mb-3 border-b')}>
              <p data-k={`${pair.translation.item_id}:q`} className="h-full py-1">
                {field(side, (t) => t.question_text, pair)}
              </p>
            </div>
          )),
        ),
      )
      rows.push(...optionRows())
    }
  } else {
    rows.push(
      both((t, side) => (
        <>
          <p data-k={`${key}:q`} className="-my-1 py-1 font-medium text-pretty">
            {field(side, (t) => t.question_text)}
          </p>
          {instructions(t, side)}
        </>
      )),
    )
    rows.push(...optionRows())
  }

  const title = first.item.kind === 'intro' ? 'Intro' : unitNumber(pairs)

  // One two-column grid of row pairs, so each row starts at the same height in both columns.
  // On a phone the grid is one column and `order` puts all of the first column first.
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-primary">{title}</CardTitle>
        {/* The prompt each run column's translation came from */}
        {columns.some((c) => isRunVersion(c.version)) && (
          <CardAction className="flex gap-2">
            {columns.map(
              (column) =>
                isRunVersion(column.version) && (
                  <PromptDialog
                    key={column.version}
                    runId={column.version.slice('run:'.length)}
                    label={column.label}
                    title={title}
                    pairs={pairs}
                  />
                ),
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid grid-cols-2 [--oc:4rem] max-md:grid-cols-1 max-md:[--oc:3rem]">
        {rows.flatMap((row, r) =>
          row.map((cell, side) => {
            const column = columns[side]
            return (
              <div
                key={`${r}-${side}`}
                lang={column.lang}
                style={{ '--o': r + side * rows.length } as CSSProperties}
                className={cn(
                  'min-w-0 max-md:order-(--o)',
                  side === 0 ? 'pr-4 max-md:pr-0' : 'border-l pl-4 max-md:border-l-0 max-md:pl-0',
                  r === 0 && rows.length > 1 && 'pb-3',
                  r === 0 && side === 1 && 'max-md:mt-4 max-md:border-t max-md:border-dashed max-md:pt-4',
                )}
              >
                {r === 0 && (
                  <span className="mb-1.5 hidden text-xs text-muted-foreground max-md:block">
                    {column.label}
                  </span>
                )}
                {cell}
              </div>
            )
          }),
        )}
      </CardContent>
    </Card>
  )
}
