// The dashboard side of scripts/check_prompts.R: for each dry run in the given folder
// (<run_id>.json, with the prompts translate.R sent in <run_id>.sent.json), rebuild the
// prompts with src/prompts.ts and compare them, in order. Loads the dashboard's modules
// through Vite, which reads the corpus for them. Exits with 1 on a difference.
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'vite'

const dir = process.argv[2]
const server = await createServer({
  root: path.resolve(import.meta.dirname, '..'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})
const { items } = await server.ssrLoadModule('/src/corpus.ts')
const { itemPrompts } = await server.ssrLoadModule('/src/prompts.ts')
await server.close()

// The corpus's pairs by their two item_ids, either way round
const pairs = new Map()
for (const item of items) {
  for (const translation of item.translations) {
    const pair = { item, translation }
    pairs.set(`${item.item_id} ${translation.item_id}`, pair)
    pairs.set(`${translation.item_id} ${item.item_id}`, pair)
  }
}

let failed = false
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.sent.json'))) {
  const run = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
  const sent: string[] = JSON.parse(
    fs.readFileSync(path.join(dir, file.replace(/\.json$/, '.sent.json')), 'utf8'),
  )
  const rows = new Map(run.translations.map((row: { input_id: string }) => [row.input_id, row]))
  const rebuilt: { id: string; prompt: string }[] = run.translations.flatMap(
    (row: { input_id: string; reference_id: string }) => {
      const pair = pairs.get(`${row.input_id} ${row.reference_id}`)
      const prompts = pair && itemPrompts(run, rows, pair)
      if (!prompts) return [{ id: row.input_id, prompt: '(not rebuilt)' }]
      return prompts.prompts
        .filter((p: { prompt?: string }) => p.prompt !== undefined)
        .map((p: { prompt: string }) => ({ id: row.input_id, prompt: p.prompt }))
    },
  )
  const at = rebuilt.findIndex((r, i) => r.prompt !== sent[i])
  const label = `${run.run_id} (${run.unit}, ${run.direction}, ${run.programs.join(' ')})`
  if (at === -1 && rebuilt.length === sent.length) {
    console.log(`${label}: ${sent.length} prompts the same`)
    continue
  }
  failed = true
  const where = at === -1 ? rebuilt.length : at
  // The first line that differs, in each
  const ours = (sent[where] ?? '(none)').split('\n')
  const theirs = (rebuilt[where]?.prompt ?? '(none)').split('\n')
  const line = ours.findIndex((l, i) => l !== theirs[i])
  const n = line === -1 ? ours.length : line
  console.log(`${label}: prompt ${where + 1} of ${sent.length} differs (${rebuilt[where]?.id}), at line ${n + 1}`)
  console.log(`  translate.R: ${ours[n] ?? '(end)'}`)
  console.log(`  dashboard:   ${theirs[n] ?? '(end)'}`)
}
process.exit(failed ? 1 : 0)
