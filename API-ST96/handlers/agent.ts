/// <reference types="node" />
import { Api } from 'grammy'
import { requireAdmin, json } from '../../crm/server/adminAuth.js'
import { agentDeps } from '../../st96_leads_bot/Consalt-agent/deps.js'
import { approveTask, confirmStep, createTask, deleteTask, rejectTask, reviseTask } from '../../st96_leads_bot/Consalt-agent/engine.js'
import { supabaseRepo } from '../../crm/server/repo.js'
import { isErr } from '../../crm/server/result.js'

export const config = { runtime: 'edge' }

// Задания агента из админки (только администраторы): create, revise, approve, confirm, reject, delete.
// Выполнение утверждённых шагов идёт в api/jobs раз в минуту.
export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const token = process.env.TELEGRAM_BOT_TOKEN
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !key) return json({ error: 'Server not configured' }, 500)
  const denied = await requireAdmin(req, url, key, ['owner','manager','support'])
  if (denied) return denied

  let b: { action?: string; id?: string; title?: string; text?: string; attach?: string[]; note?: string; on?: Record<string, boolean>; stepId?: string }
  try {
    b = (await req.json()) as typeof b
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const deps = await agentDeps(supabaseRepo(url, key), new Api(token), process.env)
  const id = b.id ?? ''
  const r =
    b.action === 'create' ? await createTask(deps, { title: b.title ?? '', text: b.text ?? '', attach: Array.isArray(b.attach) ? b.attach.filter((x) => typeof x === 'string') : [] })
    : b.action === 'revise' ? await reviseTask(deps, id, b.note ?? '')
    : b.action === 'approve' ? await approveTask(deps, id, b.on ?? {})
    : b.action === 'confirm' ? await confirmStep(deps, id, b.stepId ?? '')
    : b.action === 'reject' ? await rejectTask(deps, id)
    : b.action === 'delete' ? await deleteTask(deps, id)
    : null
  if (!r) return json({ error: 'Unknown action' }, 400)
  if (isErr(r)) return json({ error: r.error }, r.status)
  return json({ ok: true, id: r.task.id, status: r.task.status })
}
