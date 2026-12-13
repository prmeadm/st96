// Доступ к данным. Логика (server/leads, server/bot) работает через интерфейс Repo:
// в проде это Supabase, в тестах — память.
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from './env.js'
import { minskNow } from './workingHours.js'
import type { Funnel, JobRow, RunRow } from './funnels/types.js'
import type { TemplateRow } from './templates.js'
import type { AudienceClient, BroadcastRow, Segment } from './broadcasts.js'
import type { AgentStats, AgentTask } from '../../st96_leads_bot/Consalt-agent/types.js'
import type { TemplateKind } from './templates.js'
import type { BookingInsert, BookingRow } from './booking/types.js'
import type { AgentAuditRow, AgentScenarioRow, AuditInsert, ClientProjectRow, InvoiceInsert, InvoiceRow, PackageInsert, PackageRow, PackagePeriodRow, PeriodInsert, ProjectInsert, ScenarioInsert, SupportJobInsert, SupportJobRow } from '../../st96_leads_bot/Support-agent/types.js'
import { runCrmAutomation } from './crmAutomation.js'

export type ClientRow = {
  id: string
  tg_user_id: number | null
  tg_username: string | null
  name: string | null
  phone: string | null
  email: string | null
  company: string | null
  language: 'ru' | 'en'
  source: string | null
  consent_at: string | null
  opted_out_at: string | null
  last_seen_at: string | null
  admin_topic_id: number | null
  dialog_closed_at: string | null
  human_until: string | null
  selected_project_id: string | null
  client_kind: 'individual' | 'legal' | null
  legal_name: string | null
  unp: string | null
  legal_address: string | null
  bank_details: string | null
}

export type LeadInsert = {
  client_id: string | null
  source: 'site_form' | 'stand_form' | 'tg_group' | 'bot' | 'manual'
  service_key: string | null
  title: string | null
  topic: string | null
  name: string | null
  phone: string | null
  telegram: string | null
  email: string | null
  company: string | null
  comment: string | null
  interest: string | null
  lang: string | null
  landing: string | null
  utm: Record<string, string> | null
  warnings: string[]
  raw_text: string | null
  tg_chat_id: number | null
  tg_message_id: number | null
  client_kind?: 'individual' | 'legal' | null
  amount?: number
}

export type NoteInsert = {
  lead_id: string | null
  client_id: string | null
  author_name: string | null
  author_tg_id: number | null
  text: string
  source: 'group_reply' | 'group_message' | 'admin'
  tg_chat_id: number | null
  tg_message_id: number | null
  reply_to_message_id: number | null
}

export type MessageInsert = {
  client_id: string
  direction: 'in' | 'out' | 'admin'
  kind: 'text' | 'photo' | 'video' | 'audio' | 'voice' | 'file' | 'other'
  text: string | null
  tg_chat_id: number | null
  tg_message_id: number | null
}

/** Модуль кредитов клиента для /balance: активный период пакета или докупленные остатки. */
export type CreditModule = {
  title: string
  kind: 'package' | 'topup'
  period_end: string | null
  credits_left: number
  credits_limit: number
}

/** Баланс и расход кредитов клиента для команды /balance в боте. */
export type ClientCreditsOverview = {
  modules: CreditModule[]
  usage_today: { credits: number; messages: number }
}

export interface Repo {
  /** false — апдейт уже обработан (Telegram повторил доставку) */
  claimUpdate(updateId: number): Promise<boolean>
  findClient(by: { tgUserId?: number; phone?: string; username?: string; topicId?: number }): Promise<ClientRow | null>
  findClientById(id: string): Promise<ClientRow | null>
  insertClient(c: Partial<ClientRow>): Promise<ClientRow>
  updateClient(id: string, patch: Partial<ClientRow>): Promise<void>
  /** Вставка заявки; если заявка с этим сообщением Telegram уже есть, вернёт её */
  insertLead(l: LeadInsert): Promise<{ id: string; client_id: string | null; created: boolean }>
  countLeads(clientId: string): Promise<number>
  saveTgLink(token: string, v: { tg_user_id: number; username: string | null; first_name: string | null }): Promise<void>
  getTgLink(token: string): Promise<{ username: string | null; first_name: string | null } | null>
  /** Личная ссылка записи: токен клиента (?k= вместо ?c=); создаётся при первом обращении (32 hex, crypto random). */
  getOrCreateBookingToken(clientId: string): Promise<string>
  /** Токен личной ссылки → id клиента; null — неизвестный токен. Обновляет last_used_at (best-effort). */
  resolveBookingToken(token: string): Promise<string | null>
  /** Одноразовый токен из кабинета (cab_): погасить и вернуть аккаунт. */
  useCabinetLink(token: string): Promise<{ user_id: string; client_id: string } | null>
  /** Привязать Telegram к аккаунту кабинета; null — не удалось (например, Telegram уже у другого клиента). */
  linkCabinetTelegram(userId: string, tgId: number, username: string | null): Promise<{ client_id: string } | null>
  /** Вход через Telegram: бот подтверждает одноразовый токен (tga_) и запоминает данные Telegram. */
  confirmTelegramAuth(token: string, v: { tg_user_id: number; username: string | null; first_name: string | null }): Promise<boolean>
  /** Контакты из последних заявок клиента: для случаев, когда в карточке чего-то не хватает */
  leadContacts(clientId: string): Promise<{ name: string | null; phone: string | null; telegram: string | null; company: string | null }[]>
  getLead(id: string): Promise<(LeadInsert & { id: string }) | null>
  updateLead(id: string, patch: Partial<LeadInsert> & { status?: string; interests?: string[] }): Promise<void>
  findLeadByMessage(chatId: number, messageId: number): Promise<{ id: string; client_id: string | null } | null>
  findLeadByContact(by: { phone?: string; username?: string }): Promise<{ id: string; client_id: string | null } | null>
  insertNote(n: NoteInsert): Promise<void>
  insertMessage(m: MessageInsert): Promise<void>
  /** Время последнего исходящего сообщения ровно с этим текстом; null — такого не было */
  lastOutboundAt(clientId: string, text: string): Promise<string | null>
  /** Последние заявки клиента для карточки в теме */
  listLeads(clientId: string): Promise<{ service_key: string | null; company: string | null; comment: string | null; source: string; created_at: string }[]>
  /** Записывает тему, если у клиента её ещё нет; возвращает действующий номер темы */
  setTopicIfEmpty(clientId: string, topicId: number): Promise<number>

  // воронки
  listPublishedFunnels(): Promise<Funnel[]>
  getFunnel(id: string): Promise<Funnel | null>
  getRun(id: string): Promise<RunRow | null>
  findActiveRun(clientId: string): Promise<RunRow | null>
  /** Время старта последнего запуска воронки клиента (любой статус) */
  lastRunStartedAt(clientId: string): Promise<string | null>
  insertRun(r: { funnel_id: string; client_id: string; version: number; current_node: string | null; vars: Record<string, unknown> }): Promise<RunRow>
  updateRun(id: string, patch: Partial<Pick<RunRow, 'current_node' | 'status' | 'vars' | 'wake_at'>> & { finished_at?: string | null }): Promise<void>
  hasRun(clientId: string, funnelId: string): Promise<boolean>
  insertEvent(e: { run_id: string; funnel_id: string; client_id: string; node_id: string; event: string; data?: Record<string, unknown> }): Promise<void>
  // теги
  addTag(clientId: string, name: string): Promise<void>
  removeTag(clientId: string, name: string): Promise<void>
  listTags(clientId: string): Promise<string[]>
  // шаблоны сообщений
  listTemplates(): Promise<TemplateRow[]>
  getTemplate(id: string): Promise<TemplateRow | null>
  bumpTemplateUsed(id: string): Promise<void>
  recordTemplateEvent(id: string, kind: 'view' | 'use' | 'funnel' | 'broadcast'): Promise<void>
  insertLlmUsage(u: { model: string; feature: string; prompt_tokens: number; completion_tokens: number; total_tokens: number; estimated: boolean }): Promise<void>
  // рассылки
  listAudience(): Promise<AudienceClient[]>
  getBroadcast(id: string): Promise<BroadcastRow | null>
  listActiveBroadcasts(): Promise<BroadcastRow[]>
  updateBroadcast(id: string, patch: Partial<Pick<BroadcastRow, 'status' | 'sent' | 'failed' | 'total' | 'finished_at'>>): Promise<void>
  insertRecipients(broadcastId: string, clientIds: string[]): Promise<void>
  claimRecipients(broadcastId: string, limit: number): Promise<ClientRow[]>
  finishRecipient(broadcastId: string, clientId: string, status: 'sent' | 'failed' | 'pending', error?: string): Promise<void>
  recipientCounts(broadcastId: string): Promise<{ pending: number; sending: number; sent: number; failed: number }>
  // задания агента
  insertAgentTask(t: { title: string; text: string; attach: string[] }): Promise<AgentTask>
  getAgentTask(id: string): Promise<AgentTask | null>
  updateAgentTask(id: string, patch: Partial<Pick<AgentTask, 'status' | 'rev' | 'plan' | 'log' | 'report' | 'error' | 'llm_calls'>>): Promise<void>
  listRunningAgentTasks(): Promise<AgentTask[]>
  /** Берёт задание в работу; null, если им уже занят другой запуск (замок на 2 минуты) */
  claimAgentTask(id: string): Promise<AgentTask | null>
  releaseAgentTask(id: string): Promise<void>
  deleteAgentTask(id: string): Promise<void>
  agentStats(): Promise<AgentStats>
  insertTemplate(t: { title: string; kind: TemplateKind; body: string; task: string; goal: string; services: string[] }): Promise<{ id: string }>
  insertBroadcastDraft(b: { title: string; body: string; segment: Segment }): Promise<{ id: string }>
  // запись на встречу
  /** conflict: время уже занято (защита базы от двойной записи) */
  insertBooking(b: BookingInsert): Promise<{ ok: true; booking: BookingRow } | { ok: false; conflict: true }>
  getBooking(id: string): Promise<BookingRow | null>
  updateBooking(id: string, patch: Partial<Pick<BookingRow, 'status' | 'meet_url' | 'decided_at' | 'reminded_at'>>): Promise<void>
  /** Активные (на рассмотрении и подтверждённые) заявки в интервале дат по Минску, включительно */
  listActiveBookings(fromDate: string, toDate: string): Promise<BookingRow[]>
  /** Сколько у клиента будущих заявок (на рассмотрении или подтверждённых) */
  countUpcomingBookings(clientId: string, fromIso: string): Promise<number>
  countRecentBookings(contact: { phone?: string | null; telegram?: string | null }, sinceIso: string): Promise<number>
  listDueReminders(fromIso: string, toIso: string): Promise<BookingRow[]>
  // настройки платформы
  getSetting(key: string): Promise<string | null>
  setSetting(key: string, value: string): Promise<void>
  // очередь отложенных шагов
  enqueueJob(kind: string, runAt: Date, payload: Record<string, unknown>): Promise<void>
  claimJobs(limit: number): Promise<JobRow[]>
  finishJob(id: number, error?: string): Promise<void>
  // поддержка
  listPackages(): Promise<PackageRow[]>
  getPackage(id: string): Promise<PackageRow | null>
  insertPackage(p: PackageInsert): Promise<PackageRow>
  updatePackage(id: string, patch: Partial<PackageInsert>): Promise<void>
  listProjects(): Promise<ClientProjectRow[]>
  findProject(id: string): Promise<ClientProjectRow | null>
  findProjectByClient(clientId: string): Promise<ClientProjectRow | null>
  listProjectsByClient(clientId: string): Promise<ClientProjectRow[]>
  insertProject(p: ProjectInsert): Promise<ClientProjectRow>
  updateProject(id: string, patch: Partial<ProjectInsert>): Promise<void>
  getScenario(id: string): Promise<AgentScenarioRow | null>
  findScenarioByProject(projectId: string): Promise<AgentScenarioRow | null>
  upsertScenario(s: ScenarioInsert): Promise<AgentScenarioRow>
  getPeriod(id: string): Promise<PackagePeriodRow | null>
  currentPeriod(projectId: string): Promise<PackagePeriodRow | null>
  listPeriods(projectId: string): Promise<PackagePeriodRow[]>
  insertPeriod(p: PeriodInsert): Promise<PackagePeriodRow>
  updatePeriod(id: string, patch: Partial<Omit<PeriodInsert, 'project_id' | 'period_start' | 'period_end'>>): Promise<void>
  insertSupportJob(j: SupportJobInsert): Promise<SupportJobRow>
  getSupportJob(id: string): Promise<SupportJobRow | null>
  listSupportJobs(projectId: string): Promise<SupportJobRow[]>
  /** Очередь обращений со статусом queued — для worker-а. */
  listQueuedSupportJobs(limit?: number): Promise<SupportJobRow[]>
  claimSupportJob(id: string): Promise<SupportJobRow | null>
  findAwaitingConfirmationJob(clientId: string): Promise<SupportJobRow | null>
  /** Последнее обращение, ожидающее материал от клиента (clarify + reason=need_material). */
  findWaitingMaterialJob(clientId: string): Promise<SupportJobRow | null>
  updateSupportJob(id: string, patch: Partial<Omit<SupportJobInsert, 'client_id' | 'request_text'>>): Promise<void>
  insertInvoice(i: InvoiceInsert): Promise<InvoiceRow>
  getInvoice(id: string): Promise<InvoiceRow | null>
  listInvoices(clientId: string): Promise<InvoiceRow[]>
  updateInvoice(id: string, patch: Partial<Omit<InvoiceInsert, 'client_id' | 'kind' | 'amount'>>): Promise<void>
  /** Баланс кредитов клиента для /balance: активные периоды пакетов (поддержка и агент), докупки и расход агентов за сегодня. Только чтение. */
  clientCreditsOverview(clientId: string): Promise<ClientCreditsOverview>
  insertAudit(a: AuditInsert): Promise<void>
  listAudit(projectId: string): Promise<AgentAuditRow[]>
}

const cleanUser = (u: string) => u.replace(/^@/, '')

export function supabaseRepo(url: string, key: string): Repo {
  // Таймаут на каждый запрос: зависший запрос превращается в понятную ошибку вместо тихого ожидания
  // Повторяем безопасные запросы (чтение, обновление, удаление) при таймауте или сбое сети; вставки не повторяем, чтобы не плодить дубли
  const timedFetch: typeof fetch = async (input, init) => {
    const retries = (init?.method ?? 'GET').toUpperCase() === 'POST' ? 0 : 2
    let last: unknown
    for (let i = 0; i <= retries; i++) {
      try {
        return await fetch(input, { ...init, signal: AbortSignal.timeout(12_000) })
      } catch (e) {
        last = e
        if (i < retries) await new Promise((r) => setTimeout(r, 400 * (i + 1)))
      }
    }
    throw last
  }
  // Схема данных: public (по умолчанию) или crm после миграции 0015 (переменная SUPABASE_SCHEMA)
  const schema = dbSchema()
  const db = createClient(url, key, { db: { schema }, auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: timedFetch } })
  const ok = <T>(r: { data: T; error: { message: string; code?: string } | null }, what: string): T => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`)
    return r.data
  }

  // Таблицы, строки которых переносятся между карточками при слиянии (все ссылаются на clients.id через client_id).
  const CLIENT_TRANSFER_TABLES = ['client_projects', 'cart_items', 'orders', 'billing_documents', 'support_jobs', 'invoices', 'leads', 'client_credit_topups'] as const

  // Слияние карточки кабинета (fromId) в существующую карточку (toId), найденную по Telegram (§7 data-api.md).
  // Возвращает null, если слияние невозможно; иначе — флаг deleteSource: можно ли безопасно удалить fromId
  // (карточка была пустой, т.е. до переноса в ней не было ни одной связанной строки).
  const mergeCabinetClient = async (fromId: string, toId: string, tgId: number): Promise<{ deleteSource: boolean } | null> => {
    // Не забираем карточку, уже принадлежащую другому кабинетному аккаунту.
    const { data: owned } = await db.from('client_accounts').select('user_id').eq('client_id', toId).maybeSingle()
    if (owned) return null

    let empty = true
    for (const t of CLIENT_TRANSFER_TABLES) {
      const { count } = await db.from(t).select('id', { count: 'exact', head: true }).eq('client_id', fromId)
      if ((count ?? 0) > 0) {
        empty = false
        break
      }
    }

    if (!empty) {
      // У обеих карточек есть история — переносим связанные строки на целевую карточку.
      for (const t of CLIENT_TRANSFER_TABLES) {
        const { error } = await db.from(t).update({ client_id: toId }).eq('client_id', fromId)
        if (error) return null
      }
    }

    // Сохраняем email кабинетной карточки на целевой, если та его ещё не имеет (для будущего поиска по email).
    // Сначала освобождаем email у исходной: иначе unique index lower(email) отклонит установку на целевую (23505).
    const { data: fromRow } = await db.from('clients').select('email').eq('id', fromId).maybeSingle()
    const { data: toRow } = await db.from('clients').select('email').eq('id', toId).maybeSingle()
    const fromEmail = (fromRow as { email: string | null } | null)?.email ?? null
    const toEmail = (toRow as { email: string | null } | null)?.email ?? null
    if (fromEmail && !toEmail) {
      const clear = await db.from('clients').update({ email: null }).eq('id', fromId)
      if (clear.error) return null
      const set = await db.from('clients').update({ email: fromEmail }).eq('id', toId)
      if (set.error) {
        await db.from('clients').update({ email: fromEmail }).eq('id', fromId)
        return null
      }
    }

    await db.from('client_merges').insert({ from_client_id: fromId, to_client_id: toId, reason: 'telegram_merge', payload: { tg_user_id: tgId } })
    await db.from('audit_log').insert({ admin_id: null, action: 'cabinet.telegram_merge', entity: 'client', entity_id: fromId, data: { from_client_id: fromId, to_client_id: toId, tg_user_id: tgId } })
    return { deleteSource: empty }
  }

  return {
    async claimUpdate(updateId) {
      const { error } = await db.from('processed_updates').insert({ update_id: updateId })
      if (!error) return true
      if (error.code === '23505') return false
      throw new Error(`claimUpdate: ${error.message}`)
    },
    async findClient({ tgUserId, phone, username, topicId }) {
      let q = db.from('clients').select('*')
      if (topicId) q = q.eq('admin_topic_id', topicId)
      else if (tgUserId) q = q.eq('tg_user_id', tgUserId)
      else if (phone) q = q.eq('phone', phone)
      else if (username) q = q.ilike('tg_username', cleanUser(username).replace(/[%_]/g, '\\$&'))
      else return null
      return ok(await q.limit(1).maybeSingle(), 'findClient') as ClientRow | null
    },
    async findClientById(id) {
      return ok(await db.from('clients').select('*').eq('id', id).maybeSingle(), 'findClientById') as ClientRow | null
    },
    async insertClient(c) {
      return ok(await db.from('clients').insert(c).select('*').single(), 'insertClient') as ClientRow
    },
    async updateClient(id, patch) {
      ok(await db.from('clients').update(patch).eq('id', id), 'updateClient')
    },
    async insertLead(l) {
      const r = await db.from('leads').insert(l).select('id, client_id').single()
      if (r.error?.code === '23505' && l.tg_chat_id && l.tg_message_id) {
        const ex = await this.findLeadByMessage(l.tg_chat_id, l.tg_message_id)
        if (ex) return { ...ex, created: false }
      }
      const d = ok(r, 'insertLead') as { id: string; client_id: string | null }
      // Роботы CRM: новая заявка. Не ждём дольше 2,5 с — форма не должна зависать из-за Telegram.
      await Promise.race([
        runCrmAutomation(db, {
          trigger: 'lead_created',
          lead: { ...(l as Record<string, unknown>), id: d.id, client_id: d.client_id } as never,
        }).catch(() => 0),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ])
      return { ...d, created: true }
    },
    async leadContacts(clientId) {
      return (ok(await db.from('leads').select('name, phone, telegram, company').eq('client_id', clientId).order('created_at', { ascending: false }).limit(10), 'leadContacts') ?? []) as { name: string | null; phone: string | null; telegram: string | null; company: string | null }[]
    },
    async saveTgLink(token, v) {
      await db.from('tg_links').delete().lt('created_at', new Date(Date.now() - 86_400_000).toISOString()) // чистим старые
      ok(await db.from('tg_links').upsert({ token, ...v, created_at: new Date().toISOString() }), 'saveTgLink')
    },
    async getTgLink(token) {
      return ok(await db.from('tg_links').select('username, first_name').eq('token', token).gte('created_at', new Date(Date.now() - 3_600_000).toISOString()).maybeSingle(), 'getTgLink') as { username: string | null; first_name: string | null } | null
    },
    async getOrCreateBookingToken(clientId) {
      // Токен генерируется в приложении (WebCrypto random, 32 hex — работает и на Edge), не в базе:
      // невыговариваемый и не перечислимый.
      const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
      const found = ok(await db.from('booking_links').select('token').eq('client_id', clientId).maybeSingle(), 'getOrCreateBookingToken') as { token: string } | null
      if (found) return found.token
      const ins = await db.from('booking_links').insert({ client_id: clientId, token }).select('token').maybeSingle()
      if (ins.data) return (ins.data as { token: string }).token
      // Редкая гонка: параллельный запрос уже создал токен этому клиенту — берём существующий.
      const again = ok(await db.from('booking_links').select('token').eq('client_id', clientId).maybeSingle(), 'getOrCreateBookingToken') as { token: string } | null
      if (again) return again.token
      throw new Error(`getOrCreateBookingToken: ${ins.error?.message}`)
    },
    async resolveBookingToken(token) {
      const row = ok(await db.from('booking_links').select('client_id').eq('token', token).maybeSingle(), 'resolveBookingToken') as { client_id: string } | null
      if (!row) return null
      // Когда ссылку открыли: метрика использования, сбой обновления не ломает приём ссылки
      void db.from('booking_links').update({ last_used_at: new Date().toISOString() }).eq('token', token).then(() => undefined, () => undefined)
      return row.client_id
    },
    async useCabinetLink(token) {
      const now = new Date().toISOString()
      const r = await db
        .from('client_link_tokens')
        .update({ used_at: now })
        .eq('token', token)
        .is('used_at', null)
        .gt('expires_at', now)
        .select('user_id, client_id')
        .maybeSingle()
      if (r.error || !r.data) return null
      return r.data as { user_id: string; client_id: string }
    },
    async linkCabinetTelegram(userId, tgId, username) {
      const now = new Date().toISOString()
      const { data: accRow } = await db.from('client_accounts').select('client_id').eq('user_id', userId).maybeSingle()
      if (!accRow) return null
      const clientId = (accRow as { client_id: string }).client_id

      // Telegram уже привязан к другому кабинетному аккаунту — отказ (без автослияния аккаунтов).
      const { data: otherAcc } = await db
        .from('client_accounts')
        .select('user_id')
        .eq('telegram_user_id', tgId)
        .neq('user_id', userId)
        .maybeSingle()
      if (otherAcc) return null

      // Ищем существующую карточку по tg_user_id, затем по tg_username.
      let foundId: string | null = null
      const { data: byTg } = await db.from('clients').select('id').eq('tg_user_id', tgId).maybeSingle()
      if (byTg) foundId = (byTg as { id: string }).id
      if (!foundId && username) {
        const pattern = username.replace(/[\\%_]/g, '\\$&')
        // Ник — недоказуемый атрибут: по нему ищем только карточки без подтверждённого tg_user_id
        // (иначе бы их нашёл запрос по tg_user_id выше). Это не даёт слить кабинет в чужую карточку
        // с совпавшим ником, у которой уже есть свой Telegram.
        const { data: byName } = await db.from('clients').select('id').ilike('tg_username', pattern).is('tg_user_id', null).limit(1)
        const match = (byName ?? []) as { id: string }[]
        if (match.length) foundId = match[0].id
      }

      let targetId = clientId
      let deleteSource = false
      if (foundId && foundId !== clientId) {
        const merged = await mergeCabinetClient(clientId, foundId, tgId)
        if (!merged) return null
        targetId = foundId
        deleteSource = merged.deleteSource
      }

      // Переключаем аккаунт на целевую карточку (до удаления пустой, чтобы не сработал CASCADE по client_accounts).
      const acc = await db
        .from('client_accounts')
        .update({
          client_id: targetId,
          telegram_user_id: tgId,
          telegram_username: username,
          telegram_linked_at: now,
          onboarding_status: 'complete',
        })
        .eq('user_id', userId)
        .select('client_id')
        .maybeSingle()
      if (acc.error || !acc.data) return null

      const clientRes = await db.from('clients').update({ tg_user_id: tgId, tg_username: username }).eq('id', targetId)
      if (clientRes.error) {
        // Откат: аккаунт не должен выглядеть привязанным, если карточку обновить не удалось.
        await db
          .from('client_accounts')
          .update({ telegram_user_id: null, telegram_username: null, telegram_linked_at: null, onboarding_status: 'complete' })
          .eq('user_id', userId)
        return null
      }

      // Пустая кабинетная карточка теперь не нужна — удаляем (аккаунт уже переключён, история перенесена).
      if (deleteSource) {
        await db.from('clients').delete().eq('id', clientId)
      }
      return { client_id: targetId }
    },
    async confirmTelegramAuth(token, v) {
      const r = await db
        .from('client_auth_tokens')
        .update({
          status: 'confirmed',
          tg_user_id: v.tg_user_id,
          tg_username: v.username,
          tg_first_name: v.first_name,
          confirmed_at: new Date().toISOString(),
        })
        .eq('token', token)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .select('token')
        .maybeSingle()
      return !r.error && !!r.data
    },
    async countLeads(clientId) {
      return (await db.from('leads').select('id', { count: 'exact', head: true }).eq('client_id', clientId)).count ?? 0
    },
    async getLead(id) {
      return ok(await db.from('leads').select('*').eq('id', id).maybeSingle(), 'getLead') as (LeadInsert & { id: string }) | null
    },
    async updateLead(id, patch) {
      ok(await db.from('leads').update(patch).eq('id', id), 'updateLead')
    },
    async findLeadByMessage(chatId, messageId) {
      return ok(await db.from('leads').select('id, client_id').eq('tg_chat_id', chatId).eq('tg_message_id', messageId).limit(1).maybeSingle(), 'findLeadByMessage')
    },
    async findLeadByContact({ phone, username }) {
      let q = db.from('leads').select('id, client_id').order('created_at', { ascending: false }).limit(1)
      if (phone) q = q.eq('phone', phone)
      else if (username) q = q.ilike('telegram', '@' + cleanUser(username).replace(/[%_]/g, '\\$&'))
      else return null
      return ok(await q.maybeSingle(), 'findLeadByContact')
    },
    async insertNote(n) {
      ok(await db.from('lead_notes').insert(n), 'insertNote')
    },
    async insertMessage(m) {
      ok(await db.from('messages').insert(m), 'insertMessage')
    },
    async lastOutboundAt(clientId, text) {
      const r = ok(await db.from('messages').select('created_at').eq('client_id', clientId).eq('direction', 'out').eq('text', text).order('created_at', { ascending: false }).limit(1).maybeSingle(), 'lastOutboundAt')
      return (r as { created_at: string } | null)?.created_at ?? null
    },
    async listLeads(clientId) {
      return ok(await db.from('leads').select('service_key, company, comment, source, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(5), 'listLeads') ?? []
    },
    async listPublishedFunnels() {
      return (ok(await db.from('funnels').select('id, name, status, graph, ai_enabled, version').eq('status', 'published'), 'listPublishedFunnels') ?? []) as Funnel[]
    },
    async getFunnel(id) {
      return ok(await db.from('funnels').select('id, name, status, graph, ai_enabled, version').eq('id', id).maybeSingle(), 'getFunnel') as Funnel | null
    },
    async getRun(id) {
      return ok(await db.from('funnel_runs').select('*').eq('id', id).maybeSingle(), 'getRun') as RunRow | null
    },
    async findActiveRun(clientId) {
      return ok(await db.from('funnel_runs').select('*').eq('client_id', clientId).in('status', ['running', 'waiting']).order('started_at', { ascending: false }).limit(1).maybeSingle(), 'findActiveRun') as RunRow | null
    },
    async insertRun(r) {
      return ok(await db.from('funnel_runs').insert(r).select('*').single(), 'insertRun') as RunRow
    },
    async updateRun(id, patch) {
      ok(await db.from('funnel_runs').update(patch).eq('id', id), 'updateRun')
    },
    async lastRunStartedAt(clientId) {
      const r = ok(await db.from('funnel_runs').select('started_at').eq('client_id', clientId).order('started_at', { ascending: false }).limit(1).maybeSingle(), 'lastRunStartedAt') as { started_at: string } | null
      return r?.started_at ?? null
    },
    async hasRun(clientId, funnelId) {
      const { count, error } = await db.from('funnel_runs').select('id', { count: 'exact', head: true }).eq('client_id', clientId).eq('funnel_id', funnelId)
      if (error) throw new Error(`hasRun: ${error.message}`)
      return (count ?? 0) > 0
    },
    async insertEvent(e) {
      ok(await db.from('run_events').insert(e), 'insertEvent')
    },
    async addTag(clientId, name) {
      const t = ok(await db.from('tags').upsert({ name }, { onConflict: 'name' }).select('id').single(), 'addTag tag') as { id: string }
      ok(await db.from('client_tags').upsert({ client_id: clientId, tag_id: t.id }, { onConflict: 'client_id,tag_id', ignoreDuplicates: true }), 'addTag link')
    },
    async removeTag(clientId, name) {
      const t = ok(await db.from('tags').select('id').eq('name', name).maybeSingle(), 'removeTag tag') as { id: string } | null
      if (t) ok(await db.from('client_tags').delete().eq('client_id', clientId).eq('tag_id', t.id), 'removeTag link')
    },
    async listTags(clientId) {
      const rows = (ok(await db.from('client_tags').select('tags(name)').eq('client_id', clientId), 'listTags') ?? []) as unknown as { tags: { name: string } | null }[]
      return rows.map((r) => r.tags?.name).filter((x): x is string => !!x)
    },
    async listTemplates() {
      return (ok(await db.from('templates').select('*').order('fav', { ascending: false }).order('used', { ascending: false }).limit(200), 'listTemplates') ?? []) as TemplateRow[]
    },
    async getTemplate(id) {
      return (ok(await db.from('templates').select('*').eq('id', id).maybeSingle(), 'getTemplate') as TemplateRow | null) ?? null
    },
    async recordTemplateEvent(id, kind) {
      ok(await db.from('template_events').insert({ template_id: id, kind }), 'recordTemplateEvent')
    },
    async insertLlmUsage(u) {
      ok(await db.from('llm_usage').insert(u), 'insertLlmUsage')
    },
    async bumpTemplateUsed(id) {
      await this.recordTemplateEvent(id, 'use').catch(() => undefined)
      const t = ok(await db.from('templates').select('used').eq('id', id).maybeSingle(), 'bumpTemplateUsed read') as { used: number } | null
      if (t) ok(await db.from('templates').update({ used: t.used + 1 }).eq('id', id), 'bumpTemplateUsed')
    },
    async listAudience() {
      const rows = (ok(await db.from('clients').select('*, leads(service_key, interests), client_tags(tags(name))').not('tg_user_id', 'is', null).not('consent_at', 'is', null).is('opted_out_at', null).limit(5000), 'listAudience') ?? []) as unknown as (ClientRow & { leads: { service_key: string | null; interests: string[] | null }[]; client_tags: { tags: { name: string } | null }[] })[]
      return rows.map(({ leads, client_tags, ...c }) => ({
        ...c,
        services: [...new Set(leads.map((l) => l.service_key).filter((x): x is string => !!x))],
        interests: [...new Set(leads.flatMap((l) => l.interests ?? []))],
        tags: client_tags.map((t) => t.tags?.name).filter((x): x is string => !!x),
      }))
    },
    async getBroadcast(id) {
      return (ok(await db.from('broadcasts').select('*').eq('id', id).maybeSingle(), 'getBroadcast') as BroadcastRow | null) ?? null
    },
    async listActiveBroadcasts() {
      return (ok(await db.from('broadcasts').select('*').in('status', ['scheduled', 'sending']).order('created_at'), 'listActiveBroadcasts') ?? []) as BroadcastRow[]
    },
    async updateBroadcast(id, patch) {
      ok(await db.from('broadcasts').update(patch).eq('id', id), 'updateBroadcast')
    },
    async insertRecipients(broadcastId, clientIds) {
      for (let i = 0; i < clientIds.length; i += 500) {
        ok(await db.from('broadcast_recipients').upsert(clientIds.slice(i, i + 500).map((client_id) => ({ broadcast_id: broadcastId, client_id })), { onConflict: 'broadcast_id,client_id', ignoreDuplicates: true }), 'insertRecipients')
      }
    },
    async claimRecipients(broadcastId, limit) {
      const rec = (ok(await db.rpc('claim_broadcast_recipients', { p_broadcast: broadcastId, p_limit: limit }), 'claimRecipients') ?? []) as { client_id: string }[]
      if (!rec.length) return []
      return (ok(await db.from('clients').select('*').in('id', rec.map((r) => r.client_id)), 'claimRecipients clients') ?? []) as ClientRow[]
    },
    async finishRecipient(broadcastId, clientId, status, error) {
      const patch = status === 'pending' ? { status, claimed_at: null } : { status, error: error ?? null, sent_at: status === 'sent' ? new Date().toISOString() : null }
      ok(await db.from('broadcast_recipients').update(patch).eq('broadcast_id', broadcastId).eq('client_id', clientId), 'finishRecipient')
    },
    async recipientCounts(broadcastId) {
      const out = { pending: 0, sending: 0, sent: 0, failed: 0 }
      for (const k of Object.keys(out) as (keyof typeof out)[]) {
        const r = await db.from('broadcast_recipients').select('client_id', { count: 'exact', head: true }).eq('broadcast_id', broadcastId).eq('status', k)
        if (r.error) throw new Error(`recipientCounts: ${r.error.message}`)
        out[k] = r.count ?? 0
      }
      return out
    },
    async insertAgentTask(t) {
      return ok(await db.from('agent_tasks').insert(t).select('*').single(), 'insertAgentTask') as AgentTask
    },
    async getAgentTask(id) {
      return (ok(await db.from('agent_tasks').select('*').eq('id', id).maybeSingle(), 'getAgentTask') as AgentTask | null) ?? null
    },
    async updateAgentTask(id, patch) {
      ok(await db.from('agent_tasks').update(patch).eq('id', id), 'updateAgentTask')
    },
    async listRunningAgentTasks() {
      return (ok(await db.from('agent_tasks').select('*').eq('status', 'running').order('created_at'), 'listRunningAgentTasks') ?? []) as AgentTask[]
    },
    async claimAgentTask(id) {
      const lim = new Date(Date.now() - 2 * 60_000).toISOString()
      const rows = ok(await db.from('agent_tasks').update({ locked_at: new Date().toISOString() }).eq('id', id).or(`locked_at.is.null,locked_at.lt.${lim}`).select('*'), 'claimAgentTask') as AgentTask[] | null
      return rows?.[0] ?? null
    },
    async deleteAgentTask(id) {
      ok(await db.from('agent_tasks').delete().eq('id', id), 'deleteAgentTask')
    },
    async releaseAgentTask(id) {
      ok(await db.from('agent_tasks').update({ locked_at: null }).eq('id', id), 'releaseAgentTask')
    },
    async agentStats() {
      const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>, what: string) => {
        const r = await q
        if (r.error) throw new Error(`agentStats ${what}: ${r.error.message}`)
        return r.count ?? 0
      }
      const head = { count: 'exact' as const, head: true }
      const since30 = new Date(Date.now() - 30 * 86400_000).toISOString()
      const since7 = new Date(Date.now() - 7 * 86400_000).toISOString()
      const leads = (ok(await db.from('leads').select('service_key, status').gte('created_at', since30).limit(5000), 'agentStats leads') ?? []) as { service_key: string | null; status: string }[]
      const leads30: Record<string, number> = {}
      const leadStatus: Record<string, number> = {}
      for (const l of leads) {
        leads30[l.service_key ?? 'other'] = (leads30[l.service_key ?? 'other'] ?? 0) + 1
        leadStatus[l.status] = (leadStatus[l.status] ?? 0) + 1
      }
      return {
        clients: await count(db.from('clients').select('id', head), 'clients'),
        consented: await count(db.from('clients').select('id', head).not('consent_at', 'is', null).is('opted_out_at', null), 'consented'),
        optedOut: await count(db.from('clients').select('id', head).not('opted_out_at', 'is', null), 'optedOut'),
        leads30, leadStatus,
        newLeads7: await count(db.from('leads').select('id', head).gte('created_at', since7), 'newLeads7'),
        funnels: await count(db.from('funnels').select('id', head), 'funnels'),
        publishedFunnels: await count(db.from('funnels').select('id', head).eq('status', 'published'), 'publishedFunnels'),
        templates: await count(db.from('templates').select('id', head), 'templates'),
        broadcasts: await count(db.from('broadcasts').select('id', head), 'broadcasts'),
      }
    },
    async insertTemplate(t) {
      return ok(await db.from('templates').insert(t).select('id').single(), 'insertTemplate') as { id: string }
    },
    async insertBroadcastDraft(b) {
      return ok(await db.from('broadcasts').insert(b).select('id').single(), 'insertBroadcastDraft') as { id: string }
    },
    async insertBooking(b) {
      const r = await db.from('bookings').insert(b).select('*').single()
      if (r.error) {
        if (r.error.code === '23P01') return { ok: false, conflict: true }
        throw new Error(`insertBooking: ${r.error.message}`)
      }
      const booking = r.data as BookingRow
      // Роботы CRM: новая запись — тот же лид, что и заявка (падает в стадию «Новая заявка»).
      await Promise.race([
        runCrmAutomation(db, { trigger: 'booking_created', booking: { ...booking, id: booking.id } as never }).catch(() => 0),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ])
      return { ok: true, booking }
    },
    async getBooking(id) {
      return (ok(await db.from('bookings').select('*').eq('id', id).maybeSingle(), 'getBooking') as BookingRow | null) ?? null
    },
    async updateBooking(id, patch) {
      ok(await db.from('bookings').update(patch).eq('id', id), 'updateBooking')
    },
    async listActiveBookings(fromDate, toDate) {
      const from = new Date(`${fromDate}T00:00:00+03:00`).toISOString()
      const to = new Date(new Date(`${toDate}T00:00:00+03:00`).getTime() + 86_400_000).toISOString()
      return (ok(await db.from('bookings').select('*').in('status', ['pending', 'confirmed']).gte('starts_at', from).lt('starts_at', to).order('starts_at'), 'listActiveBookings') ?? []) as BookingRow[]
    },
    async countUpcomingBookings(clientId, fromIso) {
      const r = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('client_id', clientId).in('status', ['pending', 'confirmed']).gte('starts_at', fromIso)
      if (r.error) throw new Error(`countUpcomingBookings: ${r.error.message}`)
      return r.count ?? 0
    },
    async countRecentBookings(contact, sinceIso) {
      const conds = [contact.phone ? `phone.eq.${contact.phone}` : '', contact.telegram ? `telegram.eq.${contact.telegram}` : ''].filter(Boolean)
      if (!conds.length) return 0
      const r = await db.from('bookings').select('id', { count: 'exact', head: true }).gte('created_at', sinceIso).or(conds.join(','))
      if (r.error) throw new Error(`countRecentBookings: ${r.error.message}`)
      return r.count ?? 0
    },
    async listDueReminders(fromIso, toIso) {
      return (ok(await db.from('bookings').select('*').eq('status', 'confirmed').is('reminded_at', null).gte('starts_at', fromIso).lt('starts_at', toIso), 'listDueReminders') ?? []) as BookingRow[]
    },
    async getSetting(key) {
      const r = ok(await db.from('app_settings').select('value').eq('key', key).maybeSingle(), 'getSetting') as { value: unknown } | null
      return typeof r?.value === 'string' ? r.value : null
    },
    async setSetting(key, value) {
      ok(await db.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' }), 'setSetting')
    },
    async enqueueJob(kind, runAt, payload) {
      ok(await db.from('jobs').insert({ kind, run_at: runAt.toISOString(), payload }), 'enqueueJob')
    },
    async claimJobs(limit) {
      return (ok(await db.rpc('claim_jobs', { p_limit: limit }), 'claimJobs') ?? []) as JobRow[]
    },
    async finishJob(id, error) {
      ok(await db.from('jobs').update(error ? { last_error: error.slice(0, 500) } : { done_at: new Date().toISOString() }).eq('id', id), 'finishJob')
    },
    async setTopicIfEmpty(clientId, topicId) {
      const rows = ok(await db.from('clients').update({ admin_topic_id: topicId }).eq('id', clientId).is('admin_topic_id', null).select('admin_topic_id'), 'setTopicIfEmpty')
      if (rows && rows.length) return topicId
      const cur = ok(await db.from('clients').select('admin_topic_id').eq('id', clientId).single(), 'setTopicIfEmpty read')
      return cur?.admin_topic_id ?? topicId
    },
    // ─── поддержка ───
    async listPackages() {
      return (ok(await db.from('packages').select('*').order('sort_order').order('title'), 'listPackages') ?? []) as PackageRow[]
    },
    async getPackage(id) {
      return (ok(await db.from('packages').select('*').eq('id', id).maybeSingle(), 'getPackage') as PackageRow | null) ?? null
    },
    async insertPackage(p) {
      return ok(await db.from('packages').insert(p).select('*').single(), 'insertPackage') as PackageRow
    },
    async updatePackage(id, patch) {
      ok(await db.from('packages').update(patch).eq('id', id), 'updatePackage')
    },
    async listProjects() {
      return (ok(await db.from('client_projects').select('*').order('created_at'), 'listProjects') ?? []) as ClientProjectRow[]
    },
    async findProject(id) {
      return (ok(await db.from('client_projects').select('*').eq('id', id).maybeSingle(), 'findProject') as ClientProjectRow | null) ?? null
    },
    async findProjectByClient(clientId) {
      return (ok(await db.from('client_projects').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle(), 'findProjectByClient') as ClientProjectRow | null) ?? null
    },
    async listProjectsByClient(clientId) {
      return (ok(await db.from('client_projects').select('*').eq('client_id', clientId).order('created_at'), 'listProjectsByClient') ?? []) as ClientProjectRow[]
    },
    async insertProject(p) {
      return ok(await db.from('client_projects').insert(p).select('*').single(), 'insertProject') as ClientProjectRow
    },
    async updateProject(id, patch) {
      ok(await db.from('client_projects').update(patch).eq('id', id), 'updateProject')
    },
    async getScenario(id) {
      return (ok(await db.from('agent_scenarios').select('*').eq('id', id).maybeSingle(), 'getScenario') as AgentScenarioRow | null) ?? null
    },
    async findScenarioByProject(projectId) {
      return (ok(await db.from('agent_scenarios').select('*').eq('project_id', projectId).order('version', { ascending: false }).limit(1).maybeSingle(), 'findScenarioByProject') as AgentScenarioRow | null) ?? null
    },
    async upsertScenario(s) {
      return ok(await db.from('agent_scenarios').insert(s).select('*').single(), 'upsertScenario') as AgentScenarioRow
    },
    async getPeriod(id) {
      return (ok(await db.from('package_periods').select('*').eq('id', id).maybeSingle(), 'getPeriod') as PackagePeriodRow | null) ?? null
    },
    async currentPeriod(projectId) {
      // Активный период предпочтительнее pending_payment (переходное окно при смене пакета)
      const active = (ok(await db.from('package_periods').select('*').eq('project_id', projectId).eq('status', 'active').order('period_start', { ascending: false }).limit(1).maybeSingle(), 'currentPeriod') as PackagePeriodRow | null) ?? null
      if (active) return active
      return (ok(await db.from('package_periods').select('*').eq('project_id', projectId).eq('status', 'pending_payment').order('period_start', { ascending: false }).limit(1).maybeSingle(), 'currentPeriod') as PackagePeriodRow | null) ?? null
    },
    async listPeriods(projectId) {
      return (ok(await db.from('package_periods').select('*').eq('project_id', projectId).order('period_start', { ascending: false }).limit(50), 'listPeriods') ?? []) as PackagePeriodRow[]
    },
    async insertPeriod(p) {
      return ok(await db.from('package_periods').insert(p).select('*').single(), 'insertPeriod') as PackagePeriodRow
    },
    async updatePeriod(id, patch) {
      ok(await db.from('package_periods').update(patch).eq('id', id), 'updatePeriod')
    },
    async insertSupportJob(j) {
      return ok(await db.from('support_jobs').insert(j).select('*').single(), 'insertSupportJob') as SupportJobRow
    },
    async getSupportJob(id) {
      return (ok(await db.from('support_jobs').select('*').eq('id', id).maybeSingle(), 'getSupportJob') as SupportJobRow | null) ?? null
    },
    async listSupportJobs(projectId) {
      return (ok(await db.from('support_jobs').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).limit(100), 'listSupportJobs') ?? []) as SupportJobRow[]
    },
    async listQueuedSupportJobs(limit = 10) {
      return (ok(await db.from('support_jobs').select('*').eq('status', 'queued').order('created_at').limit(limit), 'listQueuedSupportJobs') ?? []) as SupportJobRow[]
    },
    async claimSupportJob(id) {
      const rows = ok(await db.from('support_jobs').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', id).eq('status', 'queued').select('*'), 'claimSupportJob') as SupportJobRow[] | null
      return rows?.[0] ?? null
    },
    async findAwaitingConfirmationJob(clientId) {
      const rows = ok(await db.from('support_jobs').select('*').eq('client_id', clientId).eq('status', 'awaiting_confirmation').order('created_at', { ascending: false }).limit(1), 'findAwaitingConfirmationJob') as SupportJobRow[] | null
      return rows?.[0] ?? null
    },
    async findWaitingMaterialJob(clientId) {
      const rows = ok(await db.from('support_jobs').select('*').eq('client_id', clientId).eq('status', 'clarify').order('created_at', { ascending: false }).limit(5), 'findWaitingMaterialJob') as SupportJobRow[] | null
      return (rows ?? []).find((j) => (j.result_json as Record<string, unknown> | null)?.reason === 'need_material') ?? null
    },
    async updateSupportJob(id, patch) {
      ok(await db.from('support_jobs').update(patch).eq('id', id), 'updateSupportJob')
    },
    async insertInvoice(i) {
      return ok(await db.from('invoices').insert(i).select('*').single(), 'insertInvoice') as InvoiceRow
    },
    async getInvoice(id) {
      return (ok(await db.from('invoices').select('*').eq('id', id).maybeSingle(), 'getInvoice') as InvoiceRow | null) ?? null
    },
    async listInvoices(clientId) {
      return (ok(await db.from('invoices').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(100), 'listInvoices') ?? []) as InvoiceRow[]
    },
    async updateInvoice(id, patch) {
      ok(await db.from('invoices').update(patch).eq('id', id), 'updateInvoice')
    },
    async clientCreditsOverview(clientId) {
      // Активные периоды пакетов проектов клиента (и поддержки, и Sale AI-агента) — с названием пакета.
      const modules: CreditModule[] = []
      const projects = (ok(await db.from('client_projects').select('id').eq('client_id', clientId), 'clientCreditsOverview projects') ?? []) as { id: string }[]
      if (projects.length) {
        const periods = (ok(await db
          .from('package_periods')
          .select('period_end, credits_limit, credits_used, packages(title)')
          .eq('status', 'active')
          .gt('period_end', new Date().toISOString())
          .in('project_id', projects.map((p) => p.id))
          .order('period_end'), 'clientCreditsOverview periods') ?? []) as unknown as { period_end: string; credits_limit: number | null; credits_used: number | null; packages: { title: string }[] | null }[]
        for (const p of periods) {
          modules.push({
            title: p.packages?.[0]?.title ?? 'Пакет',
            kind: 'package',
            period_end: p.period_end,
            credits_left: Math.max((p.credits_limit ?? 0) - (p.credits_used ?? 0), 0),
            credits_limit: p.credits_limit ?? 0,
          })
        }
      }
      // Докупленные кредиты не сгорают: показываем одной строкой — суммарный остаток.
      const topups = (ok(await db.from('client_credit_topups').select('credits, credits_used').eq('client_id', clientId), 'clientCreditsOverview topups') ?? []) as { credits: number; credits_used: number }[]
      const topupLeft = topups.reduce((s, t) => s + Math.max(t.credits - t.credits_used, 0), 0)
      if (topupLeft > 0) {
        modules.push({ title: 'Докуплено', kind: 'topup', period_end: null, credits_left: topupLeft, credits_limit: topups.reduce((s, t) => s + t.credits, 0) })
      }
      // Расход Sale AI-агентов клиента за сегодня (день по Минску, как рабочие часы).
      let usage_today = { credits: 0, messages: 0 }
      const agents = (ok(await db.from('sale_agents').select('id').eq('client_id', clientId), 'clientCreditsOverview agents') ?? []) as { id: string }[]
      if (agents.length) {
        const usageRows = (ok(await db
          .from('sale_agent_usage')
          .select('credits, messages')
          .in('agent_id', agents.map((a) => a.id))
          .eq('period_start', minskNow(new Date()).iso), 'clientCreditsOverview usage') ?? []) as { credits: number; messages: number }[]
        usage_today = usageRows.reduce((s, u) => ({ credits: s.credits + (u.credits ?? 0), messages: s.messages + (u.messages ?? 0) }), usage_today)
      }
      return { modules, usage_today }
    },
    async insertAudit(a) {
      ok(await db.from('agent_audit_log').insert(a), 'insertAudit')
    },
    async listAudit(projectId) {
      return (ok(await db.from('agent_audit_log').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).limit(200), 'listAudit') ?? []) as AgentAuditRow[]
    },
  }
}

/** Обёртка для отладки: пишет в журнал время каждого обращения к базе. */
export function tracedRepo(repo: Repo): Repo {
  return new Proxy(repo, {
    get(target, prop, receiver) {
      const fn = Reflect.get(target, prop, receiver)
      if (typeof fn !== 'function') return fn
      return async (...args: unknown[]) => {
        const t0 = Date.now()
        try {
          const r = await fn.apply(target, args)
          console.log('repo', String(prop), `${Date.now() - t0}ms`)
          return r
        } catch (e) {
          console.error('repo', String(prop), 'failed', `${Date.now() - t0}ms`, e instanceof Error ? e.message : e)
          throw e
        }
      }
    },
  })
}
