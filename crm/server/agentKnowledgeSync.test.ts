import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildSaleKnowledge } from '../shared/data/saleAgentKnowledge'

test('api/knowledge.txt синхронизирован с buildSaleKnowledge()', () => {
  const path = fileURLToPath(new URL('../../api/knowledge.txt', import.meta.url))
  const raw = readFileSync(path, 'utf8')
  assert.equal(raw.trimEnd(), buildSaleKnowledge().trimEnd(), 'перегенерируйте: npx tsx -e "..." > api/knowledge.txt')
})
