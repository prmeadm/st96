import { gunzipSync } from 'node:zlib'
import fontkit from '@pdf-lib/fontkit'
import { INTER_TTF_GZ_B64 } from '/home/dsh/work/CRM-ST96/.agents/worktrees/rust-port-cabinet/crm/server/cabinet/font.js'
import { readFileSync, writeFileSync } from 'node:fs'
const ttf = gunzipSync(Buffer.from(INTER_TTF_GZ_B64, 'base64'))
const font = fontkit.create(ttf)
const lines = readFileSync('/tmp/parity-strings.jsonl', 'utf8').split('\n').filter(Boolean)
const out: string[] = []
for (const line of lines) {
  const { s } = JSON.parse(line)
  const run = font.layout(s)
  out.push(JSON.stringify({ s, w: run.advanceWidth / font.unitsPerEm }))
}
writeFileSync('/tmp/fontkit-widths.jsonl', out.join('\n') + '\n')
console.log('done', out.length)
