// SQL к базе ST96 (Supabase, pooler). Креды берём из ~/.dsh/supabase.env (SUPABASE_DB_URL).
// Использование: node scripts/dbsql.mjs "select 1" | node scripts/dbsql.mjs --file x.sql
import fs from 'node:fs'
import pg from 'pg'

const env = fs.readFileSync(`${process.env.HOME}/.dsh/supabase.env`, 'utf8')
const url = env.match(/^SUPABASE_DB_URL=(.+)$/m)?.[1]?.trim()
if (!url) {
  console.error('SUPABASE_DB_URL не найден в ~/.dsh/supabase.env')
  process.exit(1)
}
const sql = process.argv[2] === '--file' ? fs.readFileSync(process.argv[3], 'utf8') : process.argv[2]
if (!sql) {
  console.error('Нужен SQL: node scripts/dbsql.mjs "select 1"')
  process.exit(1)
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } })
await client.connect()
try {
  const r = await client.query(sql)
  if (Array.isArray(r)) console.log(JSON.stringify(r.map((x) => x.rows), null, 1))
  else console.log(JSON.stringify(r.rows, null, 1))
} finally {
  await client.end()
}
