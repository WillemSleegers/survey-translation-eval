import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

// The settings of a translation run, as scripts/run_translation.R sets them and
// scripts/translate.R documents them. Keep in step with those by hand.

type Row = { name: ReactNode; values?: ReactNode; text: ReactNode }

const settings: Row[] = [
  {
    name: 'direction',
    values: 'en-nl, nl-en',
    text: 'Which side of each pair is translated; the other side is the reference. nl-en translates the fielded Dutch back into English. Report the two directions separately: the English is the original, not a translation of the Dutch.',
  },
  {
    name: 'programs',
    values: 'ess, eb, issp, gm, own',
    text: 'The corpus programs whose pairs are translated. Default ess, eb and issp.',
  },
  {
    name: 'unit',
    values: 'part, item',
    text: 'part (default): the stem, the question and the response options each in their own request. item: the whole item in one request, each part between its own tags (<stem>, <question>, <options>), read back by those tags. Adds _item to the run name.',
  },
  {
    name: 'context',
    values: 'any of the kinds below',
    text: 'What the prompt shows besides the text to translate, between <context> tags. Default item and translated. With unit item, those two don’t apply.',
  },
  {
    name: 'reuse',
    values: 'TRUE, FALSE',
    text: 'Unit part only. A stem, question or list of response options translated before in the run gets that translation again, so a battery’s stem and scale are translated once, with its first item. Default FALSE; adds _reuse to the run name.',
  },
  {
    name: 'n',
    values: 'a number, NULL',
    text: 'Translate only the first n pairs, for a quick try; NULL for all.',
  },
  {
    name: 'system_prompt',
    values: 'text',
    text: 'The instructions the model gets with every request. Default default_system_prompt for unit part and default_item_system_prompt for unit item.',
  },
  {
    name: 'part_prompt, options_prompt',
    values: 'template',
    text: 'Unit part: the prompt for a stem, question or intro, and for the response options. Placeholders below.',
  },
  {
    name: 'item_prompt',
    values: 'template',
    text: 'Unit item: the prompt for the whole item. The same placeholders but {part}.',
  },
  {
    name: 'context_headings',
    values: 'a heading per kind',
    text: 'The heading each kind of context gets in {context}. A kind with nothing to show is left out, heading and all.',
  },
  {
    name: 'chat',
    values: 'an ellmer chat',
    text: 'The model and how it is called. Every run so far: LM Studio, temperature 0, and api_args = list(reasoning_effort = "none") to turn thinking off.',
  },
]

const contextKinds: Row[] = [
  { name: 'preceding', text: 'Up to five elements directly before the item, whatever their block.' },
  { name: 'block', text: 'The other elements of the item’s block, before and after it.' },
  { name: 'page', text: 'The other elements on the item’s page. No fielding has pages yet.' },
  {
    name: 'memory',
    text: 'The block’s earlier items with their fielded translations. For nl-en these are the reference, so it inflates scores; report it as its own condition.',
  },
  { name: 'instructions', text: 'The interviewer or respondent instructions printed with the item.' },
  {
    name: 'guidance',
    text: 'The program’s translator guidance, only when translating the source.',
  },
  { name: 'item', text: 'Unit part: the item’s other parts, untranslated.' },
  { name: 'translated', text: 'Unit part: the item’s parts translated so far.' },
]

const placeholders: Row[] = [
  { name: '{from}, {to}', text: 'The language names, e.g. Dutch and English.' },
  {
    name: '{fielding}',
    text: 'A sentence naming the country the translation will be fielded in, or nothing. The survey itself is never named, so the model translates rather than recalls a published version.',
  },
  { name: '{context}', text: 'The context kinds the run gives, each under its heading, or (none).' },
  {
    name: '{part}',
    text: 'Unit part: battery stem, battery item (the question of an item with a stem), survey question, response options or survey intro.',
  },
  {
    name: '{text}',
    text: 'What to translate: the part, with response options numbered one per line; for unit item, the whole item with each part between its own tags.',
  },
]

function Reference({
  title,
  description,
  rows,
  withValues = false,
}: {
  title: string
  description: string
  rows: Row[]
  withValues?: boolean
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              {withValues && <TableHead>Values</TableHead>}
              <TableHead>What it does</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={i}>
                <TableCell className="align-top font-mono">{row.name}</TableCell>
                {withValues && <TableCell className="align-top">{row.values}</TableCell>}
                <TableCell className="align-top whitespace-normal">{row.text}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

export default function Docs() {
  return (
    <>
      <Reference
        title="Run settings"
        description="Set in scripts/run_translation.R. Each run saves them to runs/<run_id>/run.json, and a run's Prompt popover shows them."
        rows={settings}
        withValues
      />
      <Reference
        title="Context kinds"
        description="The values of the context setting, in the order the prompt shows them."
        rows={contextKinds}
      />
      <Reference
        title="Prompt placeholders"
        description="Filled in for each request in the part, options and item prompts. A literal brace is written doubled: {{ }}."
        rows={placeholders}
      />
    </>
  )
}
