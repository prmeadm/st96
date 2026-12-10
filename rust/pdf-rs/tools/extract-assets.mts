// Регенерирует assets/inter.ttf и assets/signature.png из исходных ассетов крейта.
// Запуск: npx tsx tools/extract-assets.mts (из папки крейта rust/pdf-rs).
import { gunzipSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { INTER_TTF_GZ_B64 } from '../../../crm/server/cabinet/font.js'
import { SIGNATURE_PNG_B64 } from '../../../crm/server/cabinet/signatureAsset.js'

const ttf = gunzipSync(Buffer.from(INTER_TTF_GZ_B64, 'base64'))
writeFileSync('assets/inter.ttf', ttf)
writeFileSync('assets/signature.png', Buffer.from(SIGNATURE_PNG_B64, 'base64'))
console.log('inter.ttf', ttf.length, 'bytes; signature.png', Buffer.from(SIGNATURE_PNG_B64, 'base64').length, 'bytes')
