import { useState } from 'react'
import { languageName, runLabel, runs } from '@/corpus'
import { pairGroups } from '@/pairs'
import {
  betterArrow,
  fieldName,
  fieldTypes,
  formatScore,
  isStale,
  scoreFiles,
  scoreNames,
  summarize,
  type ScoreField,
  type ScoreFile,
} from '@/scores'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

// The scored runs, a section per direction: the two are never pooled, since the source is
// the original and not a translation of its translation.

// Whether a run translated the sources (its inputs are source elements) or translated the
// fielded translations back
const sourceIds = new Set(
  [...pairGroups.values()].flatMap((g) => g.pairs.map((p) => p.source_id)),
)
const translatesSource = (file: ScoreFile) => sourceIds.has(file.rows[0]?.input_id ?? '')

const directionName = (direction: string) => {
  const [from, to] = direction.split('-')
  return `${languageName(from)} → ${languageName(to)}`
}

// What produced a file's scores, and for BERTScore its model and baseline
const provenance = (file: ScoreFile) =>
  [
    `Scored ${file.scored}`,
    `ditto ${file.ditto.version}`,
    `corpus ${file.corpus_commit.slice(0, 7)}`,
    ...Object.values(file.scores).flatMap((info) =>
      info.model
        ? [
            `${info.label}: ${info.model}${info.baseline ? `, baseline F1 ${formatScore(info.baseline.f1)} (${info.baseline.language}, ${info.baseline.n} pairs)` : ''}`,
          ]
        : [],
    ),
  ].join(' · ')

const count = (n: number) => <span className={cn(n === 0 && 'text-muted-foreground')}>{n}</span>

// The run's fields by type: how many, how many match, missing or added, and the mean of each score
function Summary({ file }: { file: ScoreFile }) {
  const names = scoreNames(file)
  const groups = [
    ...fieldTypes.map(({ field, label }) => ({
      label,
      rows: file.rows.filter((r) => r.field === field),
    })),
    { label: 'All', rows: file.rows },
  ].filter((g) => g.rows.length > 0)
  return (
    <Table className="tabular-nums">
      <TableHeader>
        <TableRow>
          <TableHead>Field</TableHead>
          {['n', 'Exact', 'Normalized', 'Missing', 'Added'].map((h) => (
            <TableHead key={h} className="text-right">
              {h}
            </TableHead>
          ))}
          {names.map((name) => (
            <TableHead key={name} className="text-right">
              {file.scores[name].label} {betterArrow(file.scores[name])}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map(({ label, rows }) => {
          const s = summarize(file, rows)
          return (
            <TableRow key={label} className={cn(label === 'All' && 'font-medium')}>
              <TableCell>{label}</TableCell>
              <TableCell className="text-right">{s.n}</TableCell>
              <TableCell className="text-right">{count(s.exact)}</TableCell>
              <TableCell className="text-right">{count(s.match)}</TableCell>
              <TableCell className="text-right">{count(s.missing)}</TableCell>
              <TableCell className="text-right">{count(s.added)}</TableCell>
              {names.map((name) => (
                <TableCell key={name} className="text-right">
                  {s.means[name] === undefined ? '–' : formatScore(s.means[name])}
                </TableCell>
              ))}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

// The run's fields one by one, by default those that don't match exactly, worst first by
// the chosen score; a row opens its item in the corpus view
function Fields({
  file,
  onOpen,
}: {
  file: ScoreFile
  onOpen: (runId: string, inputId: string) => void
}) {
  const names = scoreNames(file)
  const [score, setScore] = useState(names[0])
  const [field, setField] = useState<ScoreField | 'all'>('all')
  const [matches, setMatches] = useState(false)
  const info = file.scores[score]
  // Fields without the score (missing, added) first: they are the first to read
  const key = (value?: number) =>
    value === undefined ? -Infinity : info.better === 'higher' ? value : -value
  const rows = file.rows
    .filter((r) => field === 'all' || r.field === field)
    .filter((r) => matches || !r.exact)
    .sort((a, b) => key(a.scores[score]) - key(b.scores[score]))
  const differ = file.rows.filter((r) => !r.exact).length
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={score} onValueChange={setScore}>
          <SelectTrigger aria-label="Sort by">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {names.map((name) => (
                <SelectItem key={name} value={name}>
                  {file.scores[name].label}, {file.scores[name].better === 'higher' ? 'lowest' : 'highest'} first
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select value={field} onValueChange={(v) => setField(v as ScoreField | 'all')}>
          <SelectTrigger aria-label="Field type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All fields</SelectItem>
              {fieldTypes
                .filter((t) => file.rows.some((r) => r.field === t.field))
                .map((t) => (
                  <SelectItem key={t.field} value={t.field}>
                    {t.label}
                  </SelectItem>
                ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button variant="outline" aria-pressed={matches} onClick={() => setMatches(!matches)}>
          {matches ? 'Hide exact matches' : 'Show exact matches'}
        </Button>
        <span className="text-sm text-muted-foreground">
          {differ} of {file.rows.length} fields differ from the reference
        </span>
      </div>
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Field</TableHead>
            <TableHead>Translation</TableHead>
            <TableHead>Reference</TableHead>
            {names.map((name) => (
              <TableHead key={name} className="text-right">
                {file.scores[name].label} {betterArrow(file.scores[name])}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={`${row.input_id}:${row.field}:${row.option}`}
              className="cursor-pointer"
              title="Open the item"
              onClick={() => onOpen(file.run_id, row.input_id)}
            >
              <TableCell className="align-top">{row.input_id}</TableCell>
              <TableCell className="align-top">{fieldName(row)}</TableCell>
              <TableCell className="min-w-48 align-top whitespace-normal">
                {row.status === 'missing' ? <span className="text-muted-foreground">missing</span> : row.translation}
              </TableCell>
              <TableCell className="min-w-48 align-top whitespace-normal">
                {row.status === 'added' ? <span className="text-muted-foreground">added</span> : row.reference}
                {isStale(row) && (
                  <span className="block text-muted-foreground">Changed in the corpus since scoring</span>
                )}
              </TableCell>
              {names.map((name) => (
                <TableCell key={name} className={cn('text-right align-top', isStale(row) && 'line-through')}>
                  {row.scores[name] === undefined ? (
                    <span className="text-muted-foreground">{row.exact ? '=' : '–'}</span>
                  ) : (
                    formatScore(row.scores[name])
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export default function Runs({ onOpen }: { onOpen: (runId: string, inputId: string) => void }) {
  const files = Object.values(scoreFiles)
    .filter((f) => runs[f.run_id])
    .sort((a, b) => a.run_id.localeCompare(b.run_id))
  const directions = [...new Set(files.map((f) => f.direction))].sort()
  if (!files.length)
    return (
      <p className="text-muted-foreground">
        No run has been scored yet: see scripts/score.R, and the Scores section of the Docs.
      </p>
    )
  return (
    <>
      <p className="text-sm text-muted-foreground">
        The scores of each run against the references, from scripts/score.R. They are aids to
        reading, not verdicts: see the Scores section of the Docs.
      </p>
      {directions.map((direction) => (
        <Card key={direction}>
          <CardHeader>
            <CardTitle className="text-xl">{directionName(direction)}</CardTitle>
            <CardDescription>
              Not comparable with the other direction, and never averaged with it: one side of
              each pair is the original, the other its translation.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-8">
            {files
              .filter((f) => f.direction === direction)
              .map((file) => (
                <section key={file.run_id} className="flex flex-col gap-3">
                  <div>
                    <h3 className="font-semibold">{runLabel(runs[file.run_id])}</h3>
                    <p className="text-sm text-muted-foreground">
                      {translatesSource(file)
                        ? 'Translates the sources; the fielded translations are the reference.'
                        : 'Translates the fielded translations back; the sources are the reference.'}
                    </p>
                    <p className="text-sm text-muted-foreground">{provenance(file)}</p>
                  </div>
                  <Summary file={file} />
                  <p className="text-sm text-muted-foreground">
                    Score columns: the mean over the fields both sides have.
                  </p>
                  <h4 className="mt-2 font-medium">Fields</h4>
                  <Fields file={file} onOpen={onOpen} />
                </section>
              ))}
          </CardContent>
        </Card>
      ))}
    </>
  )
}
