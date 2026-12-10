// Renders the Rust port for one recorded case, for verify.py and bench.mjs.
//
// Usage:
//   node tools/render-port.mjs <case-index|input.json> [out.pdf]
//
// A case index is a line number of `cases.jsonl`; the recorded arguments are the input (marker
// objects and all), so the port sees exactly what the recorder gave the original. An
// `input.json` file is read verbatim when the argument is not a number.
//
// The port is loaded from the napi module that `rust-anything build` produced: `index.cjs`
// encodes structured arguments, revives the `$bytes` marker of the result into a `Uint8Array`
// and turns an `Err("TypeError: ...")` into a real `TypeError`.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const crate = resolve(here, '..')

const moduleCandidates = [resolve(crate, 'index.cjs'), resolve(crate, 'pdf_rs.node')]
const entry = moduleCandidates.find((p) => existsSync(p))
if (!entry) throw new Error(`no built module at ${moduleCandidates.join(' or ')}`)
const require = createRequire(import.meta.url)
const { renderPdf } = require(entry)

if (!process.env.RUST_ANYTHING_NOW_MS) process.env.RUST_ANYTHING_NOW_MS = '1700000000000'

// The recorded arguments carry the markers of the recording protocol; `index.cjs` protects
// plain objects that look like a marker by wrapping them under `$object`, so the markers are
// turned into real JS values (Date, Uint8Array) before the call, exactly as the recorder did.
const revive = (value) => {
  if (Array.isArray(value)) return value.map(revive)
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length === 1) {
      if (keys[0] === '$date') {
        const text = value.$date
        return text === 'Invalid' ? new Date(Number.NaN) : new Date(text)
      }
      if (keys[0] === '$bytes') return Uint8Array.from(value.$bytes)
      if (keys[0] === '$buffer') return Buffer.from(value.$buffer)
      if (keys[0] === '$num') return Number(value.$num)
      if (keys[0] === '$undefined') return undefined
      if (keys[0] === '$utf16') return String.fromCharCode(...value.$utf16)
      if (keys[0] === '$object') return revive(value.$object)
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v)]))
  }
  return value
}

const which = process.argv[2]
if (!which) throw new Error('usage: node tools/render-port.mjs <case-index|input.json> [out.pdf]')

let input
if (/^\d+$/.test(which)) {
  const line = readFileSync(resolve(crate, 'cases.jsonl'), 'utf8').split('\n')[Number(which) - 1]
  if (!line) throw new Error(`case ${which} is missing`)
  input = revive(JSON.parse(line).args[0])
} else {
  input = revive(JSON.parse(readFileSync(resolve(process.cwd(), which), 'utf8')))
}

const bytes = await renderPdf(input)
if (process.argv[3]) {
  writeFileSync(process.argv[3], bytes)
  console.log(`wrote ${process.argv[3]} (${bytes.length} bytes)`)
} else {
  process.stdout.write(Buffer.from(bytes))
}
