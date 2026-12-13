// Роботы CRM (docs: раздел «Автоматизация» в админке).
//
// Правило: когда (trigger) + при каких условиях (conditions) + что сделать (actions).
// Исполнение на сервере, а не в браузере: правила срабатывают и на заявках из бота/сайта.
//
// Действия используют уже существующие механизмы платформы:
//   tg_notify   — сообщение в рабочую группу Telegram (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID);
//   set_status  — смена стадии канбана (тот же статус, что тянет drag&drop);
//   add_note    — заметка в таймлайне заявки/клиента (lead_notes);
//   assign_tag  — тег клиента (tags + client_tags).
//
// Ошибка правила не должна ломать приём заявки, поэтому всё в try/catch и журналируется
// в crm_automation_log (его видно в админке).

type Db = any

export type CrmTrigger = 'lead_created' | 'booking_created' | 'stage_changed'

export type CrmLead = {
  id: string
  client_id?: string | null
  source?: string | null
  service_key?: string | null
  title?: string | null
  status?: string | null
  amount?: number | string | null
  name?: string | null
  phone?: string | null
  telegram?: string | null
  company?: string | null
  comment?: string | null
  created_at?: string | null
}

export type CrmBooking = {
  id: string
  client_id?: string | null
  service?: string | null
  name?: string | null
  phone?: string | null
  telegram?: string | null
  company?: string | null
  status?: string | null
  starts_at?: string | null
}

export type CrmEvent = {
  trigger: CrmTrigger
  lead?: CrmLead | null
  booking?: CrmBooking | null
  statusFrom?: string | null
  statusTo?: string | null
}

export type CrmConditions = {
  source?: string[]
  service?: string[]
  status_from?: string[]
  status_to?: string[]
  min_amount?: number
}

export type CrmAction =
  | { type: 'set_status'; status: string }
  | { type: 'tg_notify'; text?: string }
  | { type: 'add_note'; text?: string }
  | { type: 'assign_tag'; tag?: string }

export type CrmRule = {
  id: string
  name: string
  enabled: boolean
  trigger: CrmTrigger
  conditions: CrmConditions
  actions: CrmAction[]
  sort: number
}

/** Стадии канбана. Робот меняет status лида, для записи — ближайший аналог статуса брони. */
export const CRM_STAGES = ['new', 'in_progress', 'won', 'lost', 'spam'] as const
export type CrmStage = (typeof CRM_STAGES)[number]

export const CRM_STAGE_LABEL: Record<CrmStage, string> = {
  new: 'Новая заявка',
  in_progress: 'В работе',
  won: 'Успешно',
  lost: 'Провал',
  spam: 'Спам',
}

const arrOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function normalizeConditions(raw: unknown): CrmConditions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const min = Number(r.min_amount)
  return {
    source: arrOf(r.source).slice(0, 10),
    service: arrOf(r.service).slice(0, 20),
    status_from: arrOf(r.status_from).slice(0, 10),
    status_to: arrOf(r.status_to).slice(0, 10),
    min_amount: Number.isFinite(min) && min > 0 ? min : 0,
  }
}

export function normalizeActions(raw: unknown): CrmAction[] {
  if (!Array.isArray(raw)) return []
  const out: CrmAction[] = []
  for (const item of raw.slice(0, 10)) {
    const a = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const type = typeof a.type === 'string' ? a.type : ''
    if (type === 'set_status' && CRM_STAGES.includes(a.status as CrmStage)) out.push({ type, status: a.status as string })
    else if (type === 'tg_notify') out.push({ type, text: typeof a.text === 'string' ? a.text.slice(0, 1000) : '' })
    else if (type === 'add_note') out.push({ type, text: typeof a.text === 'string' ? a.text.slice(0, 1000) : '' })
    else if (type === 'assign_tag' && typeof a.tag === 'string' && a.tag.trim()) out.push({ type, tag: a.tag.trim().slice(0, 60) })
  }
  return out
}

/** Подходит ли событие под условия правила. Пустой список = без ограничения. */
export function ruleMatches(rule: Pick<CrmRule, 'trigger' | 'conditions'>, event: CrmEvent): boolean {
  if (rule.trigger !== event.trigger) return false
  const c = normalizeConditions(rule.conditions)
  const lead = event.lead
  if (lead) {
    if (c.source?.length && !c.source.includes(lead.source ?? '')) return false
    if (c.service?.length && !c.service.includes(lead.service_key ?? '')) return false
    if (c.min_amount && Number(lead.amount ?? 0) < c.min_amount) return false
  } else if (c.source?.length || c.service?.length) {
    // Для записей источник и услуга сравниваются с полями брони (service).
    const b = event.booking
    if (c.source?.length && !c.source.includes('booking')) return false
    if (c.service?.length && !c.service.includes(b?.service ?? '')) return false
  }
  const from = event.statusFrom ?? lead?.status ?? event.booking?.status ?? null
  const to = event.statusTo ?? null
  if (c.status_from?.length && (!from || !c.status_from.includes(from))) return false
  if (c.status_to?.length && (!to || !c.status_to.includes(to))) return false
  return true
}

/** Стадия канбана → статус записи (у записи нет «успеха», есть подтверждение). */
export function bookingStatusForStage(stage: string): 'pending' | 'confirmed' | 'rejected' | 'canceled' {
  if (stage === 'in_progress' || stage === 'won') return 'confirmed'
  if (stage === 'lost' || stage === 'spam') return 'rejected'
  return 'pending'
}

const stageOfBooking = (s: string | null | undefined): CrmStage =>
  s === 'confirmed' ? 'in_progress' : s === 'rejected' || s === 'canceled' ? 'lost' : 'new'

function cardText(event: CrmEvent): string {
  if (event.lead) {
    const l = event.lead
    return [
      '🔔 Робот CRM: новая заявка',
      l.title || l.service_key || '',
      l.name ? `Клиент: ${l.name}` : '',
      [l.phone, l.telegram, l.company].filter(Boolean).join(' · '),
      l.comment ? `Комментарий: ${l.comment.slice(0, 300)}` : '',
    ].filter(Boolean).join('\n')
  }
  const b = event.booking
  if (b) {
    return ['📅 Робот CRM: новая запись', b.name ? `Клиент: ${b.name}` : '', b.service || '', [b.phone, b.telegram].filter(Boolean).join(' · ')]
      .filter(Boolean).join('\n')
  }
  return 'Робот CRM: смена стадии'
}

async function sendTelegram(text: string): Promise<void> {
  const token = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TELEGRAM_BOT_TOKEN
  const chat = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TELEGRAM_CHAT_ID
  if (!token || !chat) return
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true }),
  }).catch(() => undefined)
}

async function ensureTag(db: Db, name: string): Promise<string | null> {
  const { data } = await db.from('tags').select('id').ilike('name', name).maybeSingle()
  if (data?.id) return data.id as string
  const { data: created, error } = await db.from('tags').insert({ name }).select('id').maybeSingle()
  if (error) {
    const again = await db.from('tags').select('id').ilike('name', name).maybeSingle()
    return (again.data?.id as string) ?? null
  }
  return (created?.id as string) ?? null
}

async function applyActions(db: Db, rule: CrmRule, event: CrmEvent): Promise<string | null> {
  for (const action of normalizeActions(rule.actions)) {
    if (action.type === 'tg_notify') {
      await sendTelegram(action.text?.trim() ? action.text : cardText(event))
    } else if (action.type === 'set_status') {
      if (event.lead) {
        await db.from('leads').update({ status: action.status }).eq('id', event.lead.id)
      } else if (event.booking) {
        await db.from('bookings').update({ status: bookingStatusForStage(action.status) }).eq('id', event.booking.id)
      }
    } else if (action.type === 'add_note' && action.text?.trim()) {
      if (event.lead) {
        await db.from('lead_notes').insert({
          lead_id: event.lead.id,
          client_id: event.lead.client_id ?? null,
          text: action.text,
          source: 'admin',
          author_name: 'Робот CRM',
        })
      }
    } else if (action.type === 'assign_tag' && action.tag) {
      const clientId = event.lead?.client_id ?? event.booking?.client_id ?? null
      if (clientId) {
        const tagId = await ensureTag(db, action.tag)
        if (tagId) await db.from('client_tags').upsert({ client_id: clientId, tag_id: tagId }, { onConflict: 'client_id,tag_id' })
      }
    }
  }
  return null
}

/** Прогнать роботов по событию. Возвращает, сколько правил сработало. */
export async function runCrmAutomation(db: Db, event: CrmEvent): Promise<number> {
  let rules: CrmRule[] = []
  try {
    const { data, error } = await db
      .from('crm_automation_rules')
      .select('id, name, enabled, trigger, conditions, actions, sort')
      .eq('trigger', event.trigger)
      .eq('enabled', true)
      .order('sort', { ascending: true })
      .limit(100)
    if (error) return 0
    rules = (data ?? []) as CrmRule[]
  } catch {
    return 0
  }

  let fired = 0
  for (const rule of rules) {
    if (!ruleMatches(rule, event)) continue
    fired++
    try {
      await applyActions(db, rule, event)
      await logRun(db, rule, event, null)
    } catch (e) {
      await logRun(db, rule, event, e instanceof Error ? e.message : 'failed')
    }
  }
  return fired
}

async function logRun(db: Db, rule: CrmRule, event: CrmEvent, error: string | null): Promise<void> {
  try {
    await db.from('crm_automation_log').insert({
      rule_id: rule.id,
      lead_id: event.lead?.id ?? null,
      booking_id: event.booking?.id ?? null,
      trigger: event.trigger,
      status: error ? 'error' : 'ok',
      error: error?.slice(0, 500) ?? null,
    })
    const { data: cur } = await db.from('crm_automation_rules').select('runs').eq('id', rule.id).maybeSingle()
    await db.from('crm_automation_rules').update({
      runs: Number((cur as { runs?: number } | null)?.runs ?? 0) + 1,
      last_run_at: new Date().toISOString(),
    }).eq('id', rule.id)
  } catch {
    /* журнал не критичен */
  }
}

export { stageOfBooking }
