// Renders the original TypeScript implementation for the visual comparison in verify.py.
//
// Usage:
//   npx tsx tools/render-original.mts <case-index|all> [outDir]
//
// A case index is a line number of `cases.jsonl`; the arguments of a recorded case are the
// input, so the port and the original are compared on identical data. `all` renders every
// recorded case that returned a PDF.
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const crate = resolve(here, '..')
const repo = resolve(crate, '../..')

// The original must be the original: `crm/server/cabinet/pdf.ts` carries the enable
// block that rebinds renderPdf to the Rust module, so force the kill switch before
// importing it.
process.env.RUST_ANYTHING_UNIT_PDF = 'original'
const { renderPdf } = await import(resolve(repo, 'crm/server/cabinet/pdf.ts'))

const which = process.argv[2] ?? 'all'
const outDir = process.argv[3] ?? '/tmp/pdfrs'
mkdirSync(outDir, { recursive: true })

const revive = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(revive)
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    const keys = Object.keys(o)
    if (keys.length === 1) {
      if (keys[0] === '$date') {
        const text = o.$date as string
        return text === 'Invalid' ? new Date(Number.NaN) : new Date(text)
      }
      if (keys[0] === '$bytes') return Uint8Array.from(o.$bytes as number[])
      if (keys[0] === '$buffer') return Buffer.from(o.$buffer as number[])
      if (keys[0] === '$num') return Number(o.$num)
      if (keys[0] === '$undefined') return undefined
      if (keys[0] === '$object') return revive(o.$object)
    }
    return Object.fromEntries(entriesRevived(o))
  }
  return value
}

const entriesRevived = (o: Record<string, unknown>): [string, unknown][] =>
  Object.entries(o).map(([k, v]) => [k, revive(v)])

// The pinned clock of the recording: `RUST_ANYTHING_NOW_MS`. The port reads it through
// `pinned::now_ms()`; the original reads the real clock, so `Date` is pinned here as well —
// otherwise the "document generated" line would be the only difference between the two.
const PINNED_MS = Number(process.env.RUST_ANYTHING_NOW_MS ?? 1700000000000)
const RealDate = Date
class PinnedDate extends RealDate {
  constructor(...args: ConstructorParameters<DateConstructor>) {
    if (args.length === 0) super(PINNED_MS)
    else super(args[0] as number)
  }
  static now() {
    return PINNED_MS
  }
}
globalThis.Date = PinnedDate as DateConstructor

const lines = readFileSync(resolve(crate, 'cases.jsonl'), 'utf8').split('\n')
const wanted = which === 'all'
  ? lines.map((_, i) => i + 1)
  : which.split(',').map((x) => Number(x.trim()))

let rendered = 0
for (const index of wanted) {
  const line = lines[index - 1]
  if (!line) continue
  const record = JSON.parse(line) as { fn: string; args?: unknown[]; ok?: { $bytes: number[] } }
  if (!record.ok) continue
  const input = revive(record.args?.[0]) as Parameters<typeof renderPdf>[0]
  const bytes = await renderPdf(input)
  writeFileSync(resolve(outDir, `orig-${index}.pdf`), bytes)
  rendered++
}
console.log(`rendered ${rendered} original PDF(s) into ${outDir}`)
