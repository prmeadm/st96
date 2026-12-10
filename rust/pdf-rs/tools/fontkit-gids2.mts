import { gunzipSync } from 'node:zlib'
import fontkit from '@pdf-lib/fontkit'
import { INTER_TTF_GZ_B64 } from '/home/dsh/work/CRM-ST96/.agents/worktrees/rust-port-cabinet/crm/server/cabinet/font.js'
import { readFileSync } from 'node:fs'
const ttf = gunzipSync(Buffer.from(INTER_TTF_GZ_B64, 'base64'))
const font = fontkit.create(ttf)
const lines = readFileSync('/tmp/gids-in.jsonl', 'utf8').split('\n').filter(Boolean)
for (const line of lines) {
  const { s } = JSON.parse(line)
  const run = font.layout(s)
  const gids = run.glyphs.map((g: any) => g.id).join(',')
  const advs = run.positions.map((p: any) => p.xAdvance).join(',')
  const total = run.positions.reduce((a: number, p: any) => a + p.xAdvance, 0)
  console.log(`${gids}|${advs}|${total / font.unitsPerEm}`)
}
