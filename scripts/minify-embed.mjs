// Минификация клиентского виджета в dist/embed/sale-agent.js.
//
// Исходник в site/public/embed остаётся читаемым (репозиторий приватный, так удобнее править).
// Клиенту уходит файл без комментариев и с короткими именами — вдвое меньше весит и не
// рассказывает внутренности. Защитой это не является: скрыть скрипт, который грузит браузер, нельзя.
import { readFile, writeFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const file = 'dist/embed/sale-agent.js'
const src = await readFile(file, 'utf8')
const out = await transform(src, { minify: true, target: 'es2017', legalComments: 'none' })
await writeFile(file, out.code)
console.log(`minify: ${file} ${src.length} → ${out.code.length} B`)
