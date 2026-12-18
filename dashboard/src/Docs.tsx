import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { scoreFiles, type ScoreInfo } from '@/scores'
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
    values: 'ess, eb, issp, gm, own, test',
    text: 'The corpus programs whose pairs are translated. Default ess, eb and issp. test is a 14-element survey of our own, English with a Dutch translation, for a quick try of a model or a prompt change in either direction.',
  },
  {
    name: 'unit',
    values: 'part, item',
    text: 'part (default): the stem, the question, the instructions and the response options each in their own request. item: the whole item in one request, each part between its own tags (<stem>, <question>, <instructions>, <options>), read back by those tags. Adds _item to the run name.',
  },
  {
    name: 'context',
    values: 'any of the kinds below',
    text: 'What the prompt shows before the text to translate, each kind under its heading and between tags named after it (<guidance>, <memory>, …). Default guidance, memory, item and translated. With unit item, item and translated don’t apply.',
  },
  {
    name: 'reuse',
    values: 'TRUE, FALSE',
    text: 'Unit part only. A stem, question or list of response options translated before in the run gets that translation again, so a battery’s stem and scale are translated once, with its first item. Default FALSE; adds _reuse to the run name.',
  },
  {
    name: 'checks',
    values: 'TRUE, FALSE',
    text: 'Check every translation: a glossary term in the source without its translation, common words of the source language left (outside parentheses), response options missing or added, a part missing, lines added. A translation with problems gets the retry prompt in the same conversation, once, and the reply with fewer problems is kept. What is left goes in notes. Default FALSE; adds _checks to the run name.',
  },
  {
    name: 'check_messages, retry_prompt',
    values: 'a message per check, template',
    text: 'With checks: the message for each kind of problem (glossary: {term}, {translation}; language: {words}; options: {n}; missing and extra_lines: {part}; all: {from}, {to}), and the prompt asking for a corrected translation, with the problems one per line in {problems}.',
  },
  {
    name: 'n',
    values: 'a number, NULL',
    text: 'Translate only the first n pairs, for a quick try; NULL for all.',
  },
  {
    name: 'system_prompt',
    values: 'text',
    text: 'The instructions the model gets with every request: how to translate, then {fielding}. A template, filled in per item: its version’s brief, with the glossary entries whose term occurs in it. Default default_system_prompt for unit part and default_item_system_prompt for unit item.',
  },
  {
    name: 'fielding_sentences',
    values: 'a sentence per fact',
    text: 'The sentence each fact of the brief of the version translated into gets in {fielding}: respondent_country, register, reading_level ({respondent_country}, {register}, {reading_level}) and glossary ({glossary}: the entries whose term occurs in the item, one per line; a term found only within a longer one, as WIA in “WIA- of WAO-uitkering”, is left out). A fact the brief doesn’t have is left out, sentence and all. The briefs are in corpus/<program>/briefs.json.',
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
    text: 'The heading each kind of context gets in {context}, above its tags. A kind with nothing to show is left out, heading, tags and all.',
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
  { name: 'page', text: 'The other elements on the item’s page. No survey has pages yet.' },
  {
    name: 'memory',
    text: 'The block’s earlier items with the run’s translations of them, so a battery’s stem and scale are worded the same throughout. An item the run hasn’t translated is left out. Runs from before it changed had the fielded translations.',
  },
  {
    name: 'guidance',
    text: 'The item’s notes on meaning (translator_guidance), only when translating the source. A term with a fixed translation goes in the glossary of the direction’s brief instead.',
  },
  { name: 'item', text: 'Unit part: the item’s other parts, untranslated.' },
  { name: 'translated', text: 'Unit part: the item’s parts translated so far.' },
]

const placeholders: Row[] = [
  { name: '{from}, {to}', text: 'The language names, from the tags of the survey’s source_language and the brief’s target_language, e.g. Dutch and British English (en-GB).' },
  {
    name: '{fielding}',
    text: 'In the system prompt: what the brief of the version translated into gives, in the fielding_sentences, or nothing. The survey itself is never named, so the model translates rather than recalls a published version.',
  },
  {
    name: '{context}',
    text: 'The context kinds the run gives, each under its heading between its own tags, or nothing; the prompt is trimmed, so it then starts at <translate>.',
  },
  {
    name: '{part}',
    text: 'Unit part: battery stem, battery item (the question of an item with a stem), survey question, survey instructions, response options or survey intro.',
  },
  {
    name: '{text}',
    text: 'What to translate: the part, with response options numbered one per line; for unit item, the whole item with each part between its own tags.',
  },
]

// What the runs page shows for each field: the comparisons score.R makes for
// every field, then each score the score files describe, so a score added to score.R shows
// here without a change.
const comparisons: Row[] = [
  {
    name: 'exact',
    values: '=',
    text: 'The translation is identical to the reference.',
  },
  {
    name: 'normalized',
    values: '≈',
    text: 'Identical after ignoring runs of whitespace, the case of the first letter, and typographic variants of quotes, apostrophes, dashes and ellipses.',
  },
  {
    name: 'missing, added',
    values: 'missing, added',
    text: 'Only the reference has the field (missing) or only the translation (added): a dropped or extra response option, or a part left out. Response options are compared by position.',
  },
]

const scoreInfos = (): [string, ScoreInfo][] => {
  const infos = new Map<string, ScoreInfo>()
  for (const file of Object.values(scoreFiles))
    for (const [name, info] of Object.entries(file.scores)) if (!infos.has(name)) infos.set(name, info)
  return [...infos]
}

const scoreRows = (): Row[] => [
  ...comparisons,
  ...scoreInfos().map(([name, info]) => ({
    name,
    values: `${info.label}, ${info.better} is better${info.range ? `, ${info.range[0]} to ${info.range[1]}` : ''}`,
    text: info.description ?? '',
  })),
]

function Scores() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scores</CardTitle>
        <CardDescription>
          How a run's translations compare with the references, field by field: an intro's text,
          a question's stem, question and instructions, and each response option.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 text-sm">
          <p>
            scripts/score.R compares each field of a run's translations with the same field of the
            reference: the pair's other side, the source with its placeholders filled when the run
            translated the translations back, the fielded translation (its faithful version where
            adapted) when it translated the sources. It saves the scores to
            scores/&lt;run_id&gt;.json with what produced them. They come from a file because the
            dashboard can't compute them: BLEU, chrF and TER are from the R package ditto, and
            BERTScore needs a llama.cpp server with an embedding model (bge-m3). Scoring a run
            again replaces its file, so a run scored without the server has no BERTScore. A run
            without a file shows no scores.
          </p>
          <p>
            The Runs page sums the scores up per run and field type, and lists each run's fields
            with their scores, by default those that differ from the reference, worst first by the
            score chosen; a field opens its item, with the reference next to the run. A
            struck-through score's reference has changed in the corpus since it was scored: score
            the run again.
          </p>
          <p>
            <span className="font-medium">The scores are aids to reading, not verdicts.</span> On
            short fields they don't tell a synonym from an error: chrF and BERTScore rank “No
            days” for “None” and “Geen” for “Geen enkele dag”, both fine, below “uren” for “uur”,
            a real error. Whether a score catches a change of meaning hasn't been tested yet. Read
            the fields; don't count them as passed or failed.
          </p>
          <p>
            Never compare or average the two directions: the source is the original, not a
            translation of its translation. BERTScore is rescaled by the score of unrelated text in the
            language translated into, so its values don't compare across directions either.
          </p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Shown as</TableHead>
              <TableHead>What it is</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scoreRows().map((row, i) => (
              <TableRow key={i}>
                <TableCell className="align-top font-mono">{row.name}</TableCell>
                <TableCell className="align-top">{row.values}</TableCell>
                <TableCell className="align-top whitespace-normal">{row.text}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-sm text-muted-foreground">
          The scores listed are those in the score files, as score.R describes them (score_info).
          BERTScore (bertscore_f1) shows once a run is scored with bert = TRUE.
        </p>
      </CardContent>
    </Card>
  )
}

function WordDiff() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Word diff</CardTitle>
        <CardDescription>
          With two columns of the corpus view in the same language, such as a run and its
          reference, the words in which they differ are marked, so a small change stands out while
          reading.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <p>
          The dashboard compares the two texts shown, field by field: an intro's text, a question's
          stem, question and instructions, and each response option by its position. A word one
          column has and the other doesn't is marked in that column: in the reference's, a word
          the run dropped; in the run's, a word it added; a word changed, as “uren” for “uur”, is
          marked in both. The source column is compared with its placeholders filled, the text
          score.R scores against; a run that translated the sources is compared with the
          translation picked in the other column, so for an adapted item pick the faithful
          version, as opening a field from the Runs page does.
        </p>
        <p>
          Words and punctuation marks are compared whole, ignoring what the normalized match
          ignores: whitespace, the case of the field's first letter, and typographic quotes,
          apostrophes, dashes and ellipses. A field the Runs page counts as a match has no marks.
          A word that moved is marked where it left and where it arrived.
        </p>
        <p>
          A mark says the texts differ there, not that the run is wrong: a synonym is marked like
          an error. The Show differences switch next to the block's title turns them off.
        </p>
      </CardContent>
    </Card>
  )
}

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
        description="Set in scripts/run_translation.R. Each run saves them to runs/<run_id>.json, and a card's Prompt dialog shows the prompts they produced for its items."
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
        description="Filled in for each request in the system prompt and the part, options and item prompts; the system prompt has no {context}, {part} or {text}. A literal brace is written doubled: {{ }}."
        rows={placeholders}
      />
      <WordDiff />
      <Scores />
    </>
  )
}
