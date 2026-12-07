// Пробный период Sale AI-агента: 7 дней бесплатно (пакет agent-start).
//
// Заявка «Запросить 7 дней» приходит менеджеру, а выдать пробу до сих пор было нечем —
// в карточке клиента не было действия, и в кабинете клиента не появлялся модуль.
// Здесь одно действие: создаём период пакета агента на 7 дней и сразу провижиним агента,
// после чего продукт виден клиенту в «Моих покупках» (Настройки + Интеграции).
//
// Правила:
// - один пробный период на проект (повторный запрос не даёт вторые 100 кредитов);
// - если у проекта уже есть активный пакет агента — пробный не нужен, отказываем;
// - проект: указанный явно, иначе текущий (с активным пакетом поддержки), иначе последний,
//   иначе создаём «Мой проект».

import { ensureAgentForProject } from './provision'

type Db = any

export const TRIAL_PACKAGE = 'agent-start'
export const TRIAL_DAYS = 7

export class TrialError extends Error {
  code: string
  status: number
  constructor(code: string, status: number, message: string) {
    super(message)
    this.code = code
    this.status = status
  }
}

export type TrialGranted = {
  agent_id: string | null
  project_id: string
  project_title: string | null
  period_id: string
  period_start: string
  period_end: string
  credits: number
}

type ProjectRow = { id: string; title: string | null }

async function resolveProject(db: Db, clientId: string, projectId?: string | null): Promise<ProjectRow> {
  if (projectId) {
    const { data } = await db.from('client_projects').select('id, title').eq('id', projectId).eq('client_id', clientId).maybeSingle()
    if (!data) throw new TrialError('project_not_found', 404, 'Проект не найден у клиента')
    return data as ProjectRow
  }

  const { data: projects } = await db
    .from('client_projects')
    .select('id, title, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
    .limit(20)
  const rows = (projects ?? []) as (ProjectRow & { created_at: string })[]
  if (rows.length) {
    // Текущий проект — тот, где идёт оплаченный пакет поддержки; иначе самый свежий.
    const { data: active } = await db
      .from('package_periods')
      .select('project_id, packages!inner(kind)')
      .in('project_id', rows.map((r) => r.id))
      .eq('status', 'active')
      .eq('packages.kind', 'support')
      .gt('period_end', new Date().toISOString())
      .order('period_end', { ascending: false })
      .limit(1)
    const activeId = ((active ?? []) as { project_id: string }[])[0]?.project_id
    return (activeId ? rows.find((r) => r.id === activeId) : null) ?? rows[rows.length - 1]
  }

  const { data: created, error } = await db
    .from('client_projects')
    .insert({ client_id: clientId, title: 'Мой проект', status: 'active' })
    .select('id, title')
    .single()
  if (error || !created) throw new TrialError('project_failed', 500, 'Не удалось создать проект')
  return created as ProjectRow
}

/** Выдать пробный период Sale AI-агента (идемпотентно по проекту: один пробный на проект). */
export async function grantAgentTrial(
  db: Db,
  clientId: string,
  opts: { projectId?: string | null; days?: number } = {},
): Promise<TrialGranted> {
  if (!clientId) throw new TrialError('client_required', 400, 'client_id обязателен')
  const days = Number.isFinite(opts.days) ? Math.min(30, Math.max(1, Math.round(Number(opts.days)))) : TRIAL_DAYS

  const { data: client } = await db.from('clients').select('id').eq('id', clientId).maybeSingle()
  if (!client) throw new TrialError('client_not_found', 404, 'Клиент не найден')

  const { data: pkg } = await db
    .from('packages')
    .select('id, code, credits, corrections_limit, features_limit, requests_limit, is_active')
    .eq('code', TRIAL_PACKAGE)
    .maybeSingle()
  if (!pkg) throw new TrialError('package_not_found', 422, 'Пакет пробного периода не настроен')

  const project = await resolveProject(db, clientId, opts.projectId)

  const { data: agentPeriods } = await db
    .from('package_periods')
    .select('id, packages!inner(kind)')
    .eq('project_id', project.id)
    .in('status', ['active', 'pending_activation'])
    .eq('packages.kind', 'agent')
    .limit(1)
  if ((agentPeriods ?? []).length) throw new TrialError('agent_period_active', 409, 'У проекта уже есть пакет агента')

  const { data: usedTrial } = await db
    .from('package_periods')
    .select('id, packages!inner(code)')
    .eq('project_id', project.id)
    .eq('packages.code', TRIAL_PACKAGE)
    .limit(1)
  if ((usedTrial ?? []).length) throw new TrialError('trial_already_granted', 409, 'Пробный период уже выдавался')

  const start = new Date()
  const end = new Date(start.getTime() + days * 86_400_000)
  const { data: period, error } = await db
    .from('package_periods')
    .insert({
      project_id: project.id,
      package_id: (pkg as { id: string }).id,
      period_start: start.toISOString(),
      period_end: end.toISOString(),
      status: 'active',
      credits_limit: (pkg as { credits: number | null }).credits ?? 0,
      corrections_limit: (pkg as { corrections_limit: number | null }).corrections_limit ?? 0,
      features_limit: (pkg as { features_limit: number | null }).features_limit ?? 0,
      requests_limit: (pkg as { requests_limit: number | null }).requests_limit ?? 0,
    })
    .select('id')
    .single()
  if (error || !period) throw new TrialError('trial_failed', 500, 'Не удалось создать пробный период')

  const agentId = await ensureAgentForProject(db, project.id)
  return {
    agent_id: agentId,
    project_id: project.id,
    project_title: project.title,
    period_id: (period as { id: string }).id,
    period_start: start.toISOString(),
    period_end: end.toISOString(),
    credits: (pkg as { credits: number | null }).credits ?? 0,
  }
}
