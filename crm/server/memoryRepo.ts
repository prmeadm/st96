// Репозиторий в памяти: для тестов логики без базы.
import type { ClientRow, CreditModule, LeadInsert, MessageInsert, NoteInsert, Repo } from './repo.js'
import { minskNow } from './workingHours.js'
import type { Funnel, JobRow, RunRow } from './funnels/types.js'
import type { TemplateRow } from './templates.js'
import type { AudienceClient, BroadcastRow } from './broadcasts.js'
import type { AgentStats, AgentTask } from '../../st96_leads_bot/Consalt-agent/types.js'
import type { BookingInsert, BookingRow } from './booking/types.js'
import type { AgentAuditRow, AgentScenarioRow, ClientProjectRow, InvoiceRow, PackagePeriodRow, PackageRow, SupportJobRow } from '../../st96_leads_bot/Support-agent/types.js'

export type MemoryRepo = Repo & {
  clients: ClientRow[]
  /** started_at запусков воронок (в RunRow этого поля нет) */
  runStartedAt: Map<string, string>
  leads: (LeadInsert & { id: string; interests?: string[] })[]
  notes: NoteInsert[]
  messages: (MessageInsert & { created_at?: string })[]
  funnels: Funnel[]
  runs: RunRow[]
  events: { run_id: string; node_id: string; event: string; data?: Record<string, unknown> }[]
  tags: Map<string, Set<string>>
  templates: TemplateRow[]
  templateEvents: { template_id: string; kind: string }[]
  tgLinks: Map<string, { username: string | null; first_name: string | null }>
  /** личные ссылки записи: токен → клиент (для тестов bookingUrlFor/resolveBookingToken) */
  bookingLinks: Map<string, string>
  cabinetLinks: Map<string, { user_id: string; client_id: string; expires_at: string; used_at: string | null }>
  cabinetAuthTokens: Map<string, { status: 'pending' | 'confirmed'; expires_at: string; tg_user_id?: number; tg_username?: string | null; tg_first_name?: string | null }>
  cabinetAccounts: Map<string, string>
  llmUsage: { model: string; feature: string; prompt_tokens: number; completion_tokens: number; total_tokens: number; estimated: boolean }[]
  broadcasts: BroadcastRow[]
  agentTasks: (AgentTask & { locked: boolean })[]
  settings: Map<string, string>
  bookings: BookingRow[]
  packages: PackageRow[]
  clientProjects: ClientProjectRow[]
  scenarios: AgentScenarioRow[]
  periods: PackagePeriodRow[]
  supportJobs: SupportJobRow[]
  invoices: InvoiceRow[]
  audit: AgentAuditRow[]
  /** докупленные кредиты клиента (crm.client_credit_topups), для /balance */
  creditTopups: { client_id: string; project_id: string | null; credits: number; credits_used: number }[]
  /** Sale AI-агенты клиента (crm.sale_agents) и их дневной расход (crm.sale_agent_usage) */
  saleAgents: { id: string; client_id: string; project_id: string | null }[]
  saleAgentUsage: { agent_id: string; period_start: string; messages: number; credits: number }[]
  /** часы для тестов: время создания заявок */
  clock: () => Date
  recipients: { broadcast_id: string; client_id: string; status: 'pending' | 'sending' | 'sent' | 'failed'; error?: string }[]
  jobs: (JobRow & { run_at: Date; done: boolean; error?: string })[]
}

export function memoryRepo(): MemoryRepo {
  let seq = 0
  const id = (p: string) => `${p}${++seq}`
  const seen = new Set<number>()
  const r: MemoryRepo = {
    clients: [], leads: [], notes: [], messages: [], funnels: [], runs: [], events: [], tags: new Map(), templates: [], templateEvents: [], tgLinks: new Map(), bookingLinks: new Map(), cabinetLinks: new Map(), cabinetAuthTokens: new Map(), cabinetAccounts: new Map(), llmUsage: [], broadcasts: [], agentTasks: [], settings: new Map(), bookings: [], packages: [], clientProjects: [], scenarios: [], periods: [], supportJobs: [], invoices: [], audit: [], clock: () => new Date(), recipients: [], jobs: [], runStartedAt: new Map(), creditTopups: [], saleAgents: [], saleAgentUsage: [],
    async claimUpdate(u) { if (seen.has(u)) return false; seen.add(u); return true },
    async findClient({ tgUserId, phone, username, topicId }) {
      if (topicId) return r.clients.find((c) => c.admin_topic_id === topicId) ?? null
      if (tgUserId) return r.clients.find((c) => c.tg_user_id === tgUserId) ?? null
      if (phone) return r.clients.find((c) => c.phone === phone) ?? null
      if (username) return r.clients.find((c) => c.tg_username?.toLowerCase() === username.replace(/^@/, '').toLowerCase()) ?? null
      return null
    },
    async findClientById(cid) { return r.clients.find((c) => c.id === cid) ?? null },
    async insertClient(c) {
      const row: ClientRow = {
        id: id('c'), tg_user_id: null, tg_username: null, name: null, phone: null, email: null, company: null,
        language: 'ru', source: null, consent_at: null, opted_out_at: null, last_seen_at: null, admin_topic_id: null, dialog_closed_at: null, human_until: null, selected_project_id: null, client_kind: null, legal_name: null, unp: null, legal_address: null, bank_details: null, ...c,
      }
      r.clients.push(row)
      return row
    },
    async updateClient(cid, patch) { Object.assign(r.clients.find((c) => c.id === cid)!, patch) },
    async insertLead(l) {
      if (l.tg_chat_id && l.tg_message_id) {
        const ex = r.leads.find((x) => x.tg_chat_id === l.tg_chat_id && x.tg_message_id === l.tg_message_id)
        if (ex) return { id: ex.id, client_id: ex.client_id, created: false }
      }
      const row = { ...l, id: id('l') }
      r.leads.push(row)
      return { id: row.id, client_id: row.client_id, created: true }
    },
    async leadContacts(cid) { return r.leads.filter((l) => l.client_id === cid).reverse().map((l) => ({ name: l.name, phone: l.phone, telegram: l.telegram, company: l.company })) },
    async saveTgLink(token, v) { r.tgLinks.set(token, { username: v.username, first_name: v.first_name }) },
    async getTgLink(token) { return r.tgLinks.get(token) ?? null },
    async getOrCreateBookingToken(clientId) {
      const ex = r.bookingLinks.get(clientId)
      if (ex) return ex
      const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
      r.bookingLinks.set(clientId, token)
      return token
    },
    async resolveBookingToken(token) {
      for (const [cid, t] of r.bookingLinks) if (t === token) return cid
      return null
    },
    async useCabinetLink(token) {
      const link = r.cabinetLinks.get(token)
      if (!link || link.used_at || Date.parse(link.expires_at) <= Date.now()) return null
      link.used_at = new Date().toISOString()
      return { user_id: link.user_id, client_id: link.client_id }
    },
    async confirmTelegramAuth(token, v) {
      const row = r.cabinetAuthTokens.get(token)
      if (!row || row.status !== 'pending' || Date.parse(row.expires_at) <= Date.now()) return false
      Object.assign(row, { status: 'confirmed', tg_user_id: v.tg_user_id, tg_username: v.username, tg_first_name: v.first_name })
      return true
    },
    async linkCabinetTelegram(userId, tgId, username) {
      const clientId = r.cabinetAccounts.get(userId)
      if (!clientId) return null
      const client = r.clients.find((c) => c.id === clientId)
      if (client) {
        client.tg_user_id = tgId
        client.tg_username = username
      }
      return { client_id: clientId }
    },
    async countLeads(cid) { return r.leads.filter((l) => l.client_id === cid).length },
    async getLead(lid) { return r.leads.find((l) => l.id === lid) ?? null },
    async updateLead(lid, patch) { Object.assign(r.leads.find((l) => l.id === lid)!, patch) },
    async findLeadByMessage(chat, msg) {
      const x = r.leads.find((l) => l.tg_chat_id === chat && l.tg_message_id === msg)
      return x ? { id: x.id, client_id: x.client_id } : null
    },
    async findLeadByContact({ phone, username }) {
      const list = [...r.leads].reverse()
      const x = phone ? list.find((l) => l.phone === phone) : username ? list.find((l) => l.telegram?.toLowerCase() === '@' + username.replace(/^@/, '').toLowerCase()) : undefined
      return x ? { id: x.id, client_id: x.client_id } : null
    },
    async insertNote(n) { r.notes.push(n) },
    async insertMessage(m) { r.messages.push({ ...m, created_at: r.clock().toISOString() }) },
    async lastOutboundAt(cid, text) {
      const list = r.messages.filter((m) => m.client_id === cid && m.direction === 'out' && m.text === text)
      return list[list.length - 1]?.created_at ?? null
    },
    async listLeads(clientId) {
      return r.leads.filter((l) => l.client_id === clientId).map((l) => ({ service_key: l.service_key, company: l.company, comment: l.comment, source: l.source, created_at: '' }))
    },
    async listPublishedFunnels() { return r.funnels.filter((f) => f.status === 'published') },
    async getFunnel(fid) { return r.funnels.find((f) => f.id === fid) ?? null },
    async getRun(rid) { return r.runs.find((x) => x.id === rid) ?? null },
    async findActiveRun(cid) { return [...r.runs].reverse().find((x) => x.client_id === cid && (x.status === 'running' || x.status === 'waiting')) ?? null },
    async insertRun(row) {
      const run: RunRow = { id: crypto.randomUUID(), status: 'running', wake_at: null, ...row }
      r.runStartedAt.set(run.id, r.clock().toISOString())
      r.runs.push(run)
      return run
    },
    async updateRun(rid, patch) { Object.assign(r.runs.find((x) => x.id === rid)!, patch) },
    async lastRunStartedAt(cid) {
      const last = [...r.runs].reverse().find((x) => x.client_id === cid)
      return last ? r.runStartedAt.get(last.id) ?? null : null
    },
    async hasRun(cid, fid) { return r.runs.some((x) => x.client_id === cid && x.funnel_id === fid) },
    async insertEvent(e) { r.events.push(e) },
    async addTag(cid, name) { (r.tags.get(cid) ?? r.tags.set(cid, new Set()).get(cid)!).add(name) },
    async removeTag(cid, name) { r.tags.get(cid)?.delete(name) },
    async listTags(cid) { return [...(r.tags.get(cid) ?? [])] },
    async listTemplates() { return [...r.templates] },
    async getTemplate(tid) { return r.templates.find((t) => t.id === tid) ?? null },
    async bumpTemplateUsed(tid) { const t = r.templates.find((x) => x.id === tid); if (t) { t.used++; r.templateEvents.push({ template_id: tid, kind: 'use' }) } },
    async recordTemplateEvent(tid, kind) { r.templateEvents.push({ template_id: tid, kind }) },
    async insertLlmUsage(u) { r.llmUsage.push(u) },
    async listAudience() {
      return r.clients.filter((c) => c.tg_user_id && c.consent_at && !c.opted_out_at).map((c): AudienceClient => ({
        ...c,
        services: [...new Set(r.leads.filter((l) => l.client_id === c.id && l.service_key).map((l) => l.service_key!))],
        interests: [...new Set(r.leads.filter((l) => l.client_id === c.id).flatMap((l) => l.interests ?? []))],
        tags: [...(r.tags.get(c.id) ?? [])],
      }))
    },
    async getBroadcast(bid) { return r.broadcasts.find((b) => b.id === bid) ?? null },
    async listActiveBroadcasts() { return r.broadcasts.filter((b) => b.status === 'scheduled' || b.status === 'sending') },
    async updateBroadcast(bid, patch) { Object.assign(r.broadcasts.find((b) => b.id === bid)!, patch) },
    async insertRecipients(bid, ids) { for (const cid of ids) if (!r.recipients.some((x) => x.broadcast_id === bid && x.client_id === cid)) r.recipients.push({ broadcast_id: bid, client_id: cid, status: 'pending' }) },
    async claimRecipients(bid, limit) {
      const pick = r.recipients.filter((x) => x.broadcast_id === bid && x.status === 'pending').slice(0, limit)
      pick.forEach((x) => { x.status = 'sending' })
      return pick.map((x) => r.clients.find((c) => c.id === x.client_id)!)
    },
    async finishRecipient(bid, cid, status, error) {
      const x = r.recipients.find((y) => y.broadcast_id === bid && y.client_id === cid)!
      x.status = status
      x.error = error
    },
    async recipientCounts(bid) {
      const l = r.recipients.filter((x) => x.broadcast_id === bid)
      const n = (s: string) => l.filter((x) => x.status === s).length
      return { pending: n('pending'), sending: n('sending'), sent: n('sent'), failed: n('failed') }
    },
    async insertAgentTask(t) {
      const row = { id: id('at'), title: t.title, text: t.text, attach: t.attach, status: 'planning' as const, rev: 1, plan: [], log: [], report: null, error: null, llm_calls: 0, created_at: new Date().toISOString(), locked: false }
      r.agentTasks.push(row)
      return row
    },
    async getAgentTask(tid) { return r.agentTasks.find((x) => x.id === tid) ?? null },
    async updateAgentTask(tid, patch) { Object.assign(r.agentTasks.find((x) => x.id === tid)!, patch) },
    async listRunningAgentTasks() { return r.agentTasks.filter((x) => x.status === 'running') },
    async claimAgentTask(tid) {
      const x = r.agentTasks.find((y) => y.id === tid)
      if (!x || x.locked) return null
      x.locked = true
      return x
    },
    async deleteAgentTask(tid) { r.agentTasks = r.agentTasks.filter((x) => x.id !== tid) },
    async releaseAgentTask(tid) { const x = r.agentTasks.find((y) => y.id === tid); if (x) x.locked = false },
    async agentStats(): Promise<AgentStats> {
      const leads30: Record<string, number> = {}
      const leadStatus: Record<string, number> = {}
      for (const l of r.leads) { leads30[l.service_key ?? 'other'] = (leads30[l.service_key ?? 'other'] ?? 0) + 1 }
      return {
        clients: r.clients.length, consented: r.clients.filter((c) => c.consent_at && !c.opted_out_at).length, optedOut: r.clients.filter((c) => c.opted_out_at).length,
        leads30, leadStatus, newLeads7: r.leads.length, funnels: r.funnels.length, publishedFunnels: r.funnels.filter((f) => f.status === 'published').length,
        templates: r.templates.length, broadcasts: r.broadcasts.length,
      }
    },
    async insertTemplate(t) {
      const row = { id: id('tpl'), fav: false, used: 0, body_en: null, media_url: null, updated_at: '', ...t }
      r.templates.push(row)
      return { id: row.id }
    },
    async insertBroadcastDraft(b) {
      const row: BroadcastRow = { id: id('bc'), title: b.title, kind: 'text', body: b.body, body_en: null, media_url: null, segment: b.segment, status: 'draft', scheduled_at: null, total: 0, sent: 0, failed: 0, created_at: '', finished_at: null }
      r.broadcasts.push(row)
      return { id: row.id }
    },
    async insertBooking(b: BookingInsert) {
      const overlap = r.bookings.some((x) => (x.status === 'pending' || x.status === 'confirmed') && Date.parse(b.starts_at) < Date.parse(x.ends_at) && Date.parse(b.ends_at) > Date.parse(x.starts_at))
      if (overlap) return { ok: false as const, conflict: true as const }
      const row: BookingRow = { ...b, id: id('bk'), status: 'pending', meet_url: null, reminded_at: null, decided_at: null, created_at: r.clock().toISOString() }
      r.bookings.push(row)
      return { ok: true as const, booking: row }
    },
    async getBooking(bid) { return r.bookings.find((x) => x.id === bid) ?? null },
    async updateBooking(bid, patch) { Object.assign(r.bookings.find((x) => x.id === bid)!, patch) },
    async listActiveBookings(fromDate, toDate) {
      const from = Date.parse(`${fromDate}T00:00:00+03:00`)
      const to = Date.parse(`${toDate}T00:00:00+03:00`) + 86_400_000
      return r.bookings.filter((x) => (x.status === 'pending' || x.status === 'confirmed') && Date.parse(x.starts_at) >= from && Date.parse(x.starts_at) < to)
    },
    async countUpcomingBookings(cid, from) { return r.bookings.filter((x) => x.client_id === cid && (x.status === 'pending' || x.status === 'confirmed') && x.starts_at >= from).length },
    async countRecentBookings(c, since) {
      return r.bookings.filter((x) => x.created_at >= since && ((c.phone && x.phone === c.phone) || (c.telegram && x.telegram === c.telegram))).length
    },
    async listDueReminders(from, to) {
      return r.bookings.filter((x) => x.status === 'confirmed' && !x.reminded_at && x.starts_at >= from && x.starts_at < to)
    },
    async getSetting(key) { return r.settings.get(key) ?? null },
    async setSetting(key, value) { r.settings.set(key, value) },
    async enqueueJob(kind, runAt, payload) { r.jobs.push({ id: ++seq, kind, payload, attempts: 0, run_at: runAt, done: false }) },
    async claimJobs(limit) {
      const due = r.jobs.filter((j) => !j.done && j.run_at.getTime() <= Date.now()).slice(0, limit)
      due.forEach((j) => { j.attempts++ })
      return due.map(({ id: jid, kind, payload, attempts }) => ({ id: jid, kind, payload, attempts }))
    },
    async finishJob(jid, error) {
      const j = r.jobs.find((x) => x.id === jid)!
      if (error) j.error = error
      else j.done = true
    },
    async setTopicIfEmpty(clientId, topicId) {
      const c = r.clients.find((x) => x.id === clientId)!
      if (c.admin_topic_id == null) c.admin_topic_id = topicId
      return c.admin_topic_id
    },
    // ─── поддержка ───
    async listPackages() { return [...r.packages].sort((a, b) => a.sort_order - b.sort_order) },
    async getPackage(pid) { return r.packages.find((p) => p.id === pid) ?? null },
    async insertPackage(p) {
      const row: PackageRow = { id: id('pkg'), description: null, price: null, currency: 'BYN', period: 'month', credits: null, corrections_limit: null, features_limit: null, requests_limit: null, features_allowed: null, sla_note: null, is_active: true, sort_order: 0, created_at: '', updated_at: '', ...p }
      r.packages.push(row)
      return row
    },
    async updatePackage(pid, patch) { Object.assign(r.packages.find((p) => p.id === pid)!, patch) },
    async listProjects() { return [...r.clientProjects] },
    async findProject(pid) { return r.clientProjects.find((p) => p.id === pid) ?? null },
    async findProjectByClient(cid) { return [...r.clientProjects].reverse().find((p) => p.client_id === cid) ?? null },
    async listProjectsByClient(cid) { return r.clientProjects.filter((p) => p.client_id === cid) },
    async insertProject(p) {
      const row: ClientProjectRow = { id: id('pr'), package_id: null, workspace_path: null, repo_url: null, deploy_target: null, default_branch: 'main', deploy_cmd: null, status: 'active', agent_scenario_id: null, created_at: '', updated_at: '', ...p }
      r.clientProjects.push(row)
      return row
    },
    async updateProject(pid, patch) { Object.assign(r.clientProjects.find((p) => p.id === pid)!, patch) },
    async getScenario(sid) { return r.scenarios.find((s) => s.id === sid) ?? null },
    async findScenarioByProject(pid) { return [...r.scenarios].reverse().find((s) => s.project_id === pid) ?? null },
    async upsertScenario(s) {
      const row: AgentScenarioRow = { id: id('sc'), project_id: null, system_prompt: '', scope_notes: null, stop_conditions: null, allowed_actions: null, version: 1, created_at: '', updated_at: '', ...s }
      r.scenarios.push(row)
      return row
    },
    async getPeriod(pid) { return r.periods.find((p) => p.id === pid) ?? null },
    async currentPeriod(projectId) {
      const byStart = (a: PackagePeriodRow, b: PackagePeriodRow) => Date.parse(b.period_start) - Date.parse(a.period_start)
      const open = r.periods.filter((p) => p.project_id === projectId && (p.status === 'active' || p.status === 'pending_payment'))
      return open.find((p) => p.status === 'active') ?? open.filter((p) => p.status === 'pending_payment').sort(byStart)[0] ?? null
    },
    async listPeriods(projectId) { return r.periods.filter((p) => p.project_id === projectId).sort((a, b) => Date.parse(b.period_start) - Date.parse(a.period_start)) },
    async insertPeriod(p) {
      const row: PackagePeriodRow = { id: id('per'), package_id: null, status: 'pending_payment', payment_id: null, corrections_limit: null, features_limit: null, requests_limit: null, credits_limit: null, credits_used: 0, corrections_used: 0, features_used: 0, requests_used: 0, created_at: '', ...p }
      r.periods.push(row)
      return row
    },
    async updatePeriod(pid, patch) { Object.assign(r.periods.find((p) => p.id === pid)!, patch) },
    async insertSupportJob(j) {
      const row: SupportJobRow = { id: id('sj'), project_id: null, message_id: null, status: 'queued', edits_json: [], edits_count: 0, result_json: null, tokens_used: 0, st_credits: 0, usd_cost: 0, started_at: null, finished_at: null, created_at: '', ...j, voice_file_id: j.voice_file_id ?? null, attachments_json: j.attachments_json ?? null }
      r.supportJobs.push(row)
      return row
    },
    async getSupportJob(jid) { return r.supportJobs.find((x) => x.id === jid) ?? null },
    async listSupportJobs(projectId) { return r.supportJobs.filter((x) => x.project_id === projectId).reverse() },
    async listQueuedSupportJobs(limit = 10) { return r.supportJobs.filter((x) => x.status === 'queued').slice(0, limit) },
    async findAwaitingConfirmationJob(clientId) { return r.supportJobs.filter((x) => x.client_id === clientId && x.status === 'awaiting_confirmation').slice(-1)[0] ?? null },
    async findWaitingMaterialJob(clientId) { return r.supportJobs.filter((x) => x.client_id === clientId && x.status === 'clarify' && (x.result_json as Record<string, unknown> | null)?.reason === 'need_material').slice(-1)[0] ?? null },
    async claimSupportJob(jid) {
      const x = r.supportJobs.find((y) => y.id === jid)
      if (!x || x.status !== 'queued') return null
      x.status = 'running'
      x.started_at = r.clock().toISOString()
      return x
    },
    async updateSupportJob(jid, patch) { Object.assign(r.supportJobs.find((x) => x.id === jid)!, patch) },
    async insertInvoice(i) {
      const row: InvoiceRow = { id: id('inv'), project_id: null, period_id: null, currency: 'BYN', status: 'draft', link_or_file: null, confirmed_by: null, confirmed_at: null, created_at: '', updated_at: '', ...i }
      r.invoices.push(row)
      return row
    },
    async getInvoice(iid) { return r.invoices.find((x) => x.id === iid) ?? null },
    async listInvoices(clientId) { return r.invoices.filter((x) => x.client_id === clientId).reverse() },
    async updateInvoice(iid, patch) { Object.assign(r.invoices.find((x) => x.id === iid)!, patch) },
    async clientCreditsOverview(clientId) {
      // Активные периоды пакетов проектов клиента (поддержка и агент), затем суммарная докупка.
      const modules: CreditModule[] = []
      const projectIds = new Set(r.clientProjects.filter((p) => p.client_id === clientId).map((p) => p.id))
      const nowMs = r.clock().getTime()
      for (const p of r.periods) {
        if (!projectIds.has(p.project_id) || p.status !== 'active' || Date.parse(p.period_end) <= nowMs) continue
        modules.push({
          title: r.packages.find((k) => k.id === p.package_id)?.title ?? 'Пакет',
          kind: 'package',
          period_end: p.period_end,
          credits_left: Math.max((p.credits_limit ?? 0) - p.credits_used, 0),
          credits_limit: p.credits_limit ?? 0,
        })
      }
      const topups = r.creditTopups.filter((t) => t.client_id === clientId && t.credits_used < t.credits)
      const topupLeft = topups.reduce((s, t) => s + (t.credits - t.credits_used), 0)
      if (topupLeft > 0) {
        modules.push({ title: 'Докуплено', kind: 'topup', period_end: null, credits_left: topupLeft, credits_limit: topups.reduce((s, t) => s + t.credits, 0) })
      }
      // Расход Sale AI-агентов клиента за сегодня (день по Минску, как рабочие часы).
      const agentIds = new Set(r.saleAgents.filter((a) => a.client_id === clientId).map((a) => a.id))
      const today = minskNow(r.clock()).iso
      const usage_today = r.saleAgentUsage
        .filter((u) => agentIds.has(u.agent_id) && u.period_start === today)
        .reduce((s, u) => ({ credits: s.credits + (u.credits ?? 0), messages: s.messages + (u.messages ?? 0) }), { credits: 0, messages: 0 })
      return { modules, usage_today }
    },
    async insertAudit(a) { r.audit.push({ id: ++seq, client_id: null, project_id: null, job_id: null, payload: null, created_at: r.clock().toISOString(), ...a }) },
    async listAudit(projectId) { return r.audit.filter((x) => x.project_id === projectId).reverse() },
  }
  return r
}
