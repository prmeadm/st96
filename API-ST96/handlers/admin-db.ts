/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { currentAdmin, json } from '../../crm/server/adminAuth.js'
import { adminTableAccess, allowedAdminRpc, allowedAdminRowQuery, maskAdminData } from '../../crm/server/adminDbPolicy.js'
import { dbSchema } from '../../crm/server/env.js'

export const config = { runtime: 'edge' }

// Универсальный серверный доступ админки к БД (service_role) вместо прямого Supabase в браузере.
// Тело: { table, ops: [[method, ...args], ...], terminal?: 'single'|'maybeSingle' }
//   или { rpc: { name, args } }
const METHODS = new Set([
  'select', 'insert', 'update', 'delete', 'upsert',
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is', 'or', 'match', 'contains',
  'order', 'limit', 'range', 'filter',
])
const WRITE_METHODS = new Set(['insert', 'update', 'delete', 'upsert'])

type Body = { table?: string; ops?: [string, ...unknown[]][]; terminal?: string; rpc?: { name?: string; args?: unknown } }

export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const actor = await currentAdmin(req, url, key)
  if (actor instanceof Response) return actor
  const role = actor.role

  let b: Body
  try { b = (await req.json()) as Body } catch { return json({ error: 'Invalid JSON' }, 400) }

  const db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })

  if (b.rpc) {
    const name = String(b.rpc.name || '')
    if (!/^[a-z_][a-z0-9_]*$/i.test(name)) return json({ error: 'bad rpc' }, 400)
    if (!allowedAdminRpc(name, role)) return json({ error: 'Forbidden' }, 403)
    const { data, error } = await db.rpc(name as never, (b.rpc.args ?? {}) as never)
    return json({ data, error: error ? { message: error.message, code: error.code } : null })
  }

  const table = String(b.table || '')
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) return json({ error: 'bad table' }, 400)
  const access = adminTableAccess(table, role)
  if (!access) return json({ error: 'Forbidden' }, 403)
  const wantsWrite = Array.isArray(b.ops) && b.ops.some((op) => Array.isArray(op) && WRITE_METHODS.has(String(op[0])))
  if (wantsWrite && access !== 'rw') return json({ error: 'Forbidden' }, 403)
  if (table === 'admins' && !allowedAdminRowQuery(b.ops, actor.userId)) return json({ error: 'Forbidden' }, 403)

  /* eslint-disable @typescript-eslint/no-explicit-any */
  let q: any = db.from(table)
  for (const [method, ...args] of b.ops ?? []) {
    if (!METHODS.has(method) || typeof q[method] !== 'function') return json({ error: 'bad method: ' + method }, 400)
    q = q[method](...args)
  }
  if (b.terminal === 'single') q = q.single()
  else if (b.terminal === 'maybeSingle') q = q.maybeSingle()
  const { data, error, count, status } = await q
  return json({
    data: maskAdminData(table, role, data),
    error: error ? { message: error.message, code: error.code, details: error.details, hint: error.hint } : null,
    count,
    status,
  })
}
