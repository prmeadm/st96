/// <reference types="node" />
import { Api } from 'grammy'
import { json } from '../../crm/server/adminAuth.js'
import { buildIcs } from '../../crm/server/booking/ics.js'
import { notifyAdminsNewBooking } from '../../crm/server/booking/notify.js'
import { FORMAT_KEYS, FORMAT_LABEL, isDate, minskNow, type FormatKey } from '../../crm/server/booking/schedule.js'
import { SITE_SERVICES } from '../../crm/server/catalog.js'
import { clientContacts, createBooking, loadDay, loadMonth } from '../../crm/server/booking/service.js'
import { supabaseRepo } from '../../crm/server/repo.js'
import { isErr } from '../../crm/server/result.js'

export const config = { runtime: 'edge' }

// Публичная запись на встречу (страница st96.by/book). Данные клиентов наружу не отдаются: только свободные слоты.
//   GET  ?ics=<id>     файл календаря подтверждённой встречи
//   POST config|month|day|create
export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const repo = supabaseRepo(url, key)

  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('ics') ?? ''
    const b = /^[0-9a-f-]{36}$/.test(id) ? await repo.getBooking(id) : null
    if (!b || b.status !== 'confirmed') return new Response('Not found', { status: 404 })
    return new Response(buildIcs(b), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="st96-meeting.ics"', 'Cache-Control': 'no-store' } })
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let b: Record<string, unknown>
  try {
    b = (await req.json()) as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const now = new Date()
  const format = FORMAT_KEYS.includes(b.format as FormatKey) ? (b.format as FormatKey) : null

  // Первая загрузка страницы одним запросом: настройки и календарь текущего месяца (расписание и заявки читаются параллельно)
  if (b.action === 'config' || b.action === 'init') {
    const today = minskNow(now).date
    const month = b.action === 'init' && typeof b.month === 'string' && /^\d{4}-\d{2}$/.test(b.month) ? b.month : today.slice(0, 7)
    const { S, days } = await loadMonth(repo, month, format, now)
    return json({
      services: SITE_SERVICES.map((x) => ({ key: x.key, ru: x.ru, en: x.en, infoRu: x.infoRu, infoEn: x.infoEn, url: x.url, urlEn: x.urlEn, minutes: S.rules.duration })),
      formats: FORMAT_KEYS.map((k) => ({ key: k, ru: FORMAT_LABEL[k].ru, en: FORMAT_LABEL[k].en })),
      offlineDays: S.rules.offlineDays, today, horizon: S.rules.horizon, month, days,
    })
  }
  // Личная ссылка записи: контакты клиента подставляются в форму из его карточки.
  // Новые ссылки — по токену (?k=): не утекает UUID клиента через referer/логи.
  // Старые ?c=<uuid> продолжают работать (совместимость 30+ дней, пока живы в переписках).
  if (b.action === 'client') {
    if (typeof b.token === 'string' && /^[a-f0-9]{32}$/.test(b.token)) {
      const cid = await repo.resolveBookingToken(b.token).catch(() => null)
      return json({ client: cid ? await clientContacts(repo, cid) : null })
    }
    const id = typeof b.id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(b.id) ? b.id : null
    return json({ client: id ? await clientContacts(repo, id) : null })
  }
  // Ник из Telegram для формы: страница опрашивает, пока человек не нажмёт «Запустить» в боте (токен одноразовый, id не отдаётся)
  if (b.action === 'tg_poll') {
    const token = typeof b.token === 'string' && /^[a-f0-9]{16,32}$/.test(b.token) ? b.token : null
    const v = token ? await repo.getTgLink(token).catch(() => null) : null
    return json(v ? { ready: true, username: v.username ? `@${v.username}` : '', name: v.first_name ?? '' } : { ready: false })
  }
  if (b.action === 'month') {
    if (typeof b.month !== 'string' || !/^\d{4}-\d{2}$/.test(b.month)) return json({ error: 'Неверный запрос' }, 400)
    return json({ days: (await loadMonth(repo, b.month, format, now)).days })
  }
  if (b.action === 'day') {
    if (!isDate(b.date)) return json({ error: 'Неверный запрос' }, 400)
    const d = await loadDay(repo, b.date, format, now)
    return json({ closed: d.closed, why: d.why, slots: d.slots.map((s) => ({ t: s.t, free: s.free })) })
  }
  if (b.action === 'create') {
    if (typeof b.website === 'string' && b.website) return json({ ok: true }) // ловушка для ботов: скрытое поле
    // Новые личные ссылки — токен (?k=); старые ?c=<uuid> продолжают работать (совместимость 30+ дней)
    let clientId: unknown = b.clientId
    if (typeof b.token === 'string' && /^[a-f0-9]{32}$/.test(b.token)) {
      clientId = (await repo.resolveBookingToken(b.token).catch(() => null)) ?? undefined
    }
    const r = await createBooking(repo, {
      service: b.service, format: b.format, date: b.date, time: b.time, name: b.name, company: b.company, telegram: b.telegram, phone: b.phone,
      goal: b.goal, comment: b.comment, topics: b.topics, clientId, runId: typeof b.runId === 'string' ? b.runId : null, runNode: typeof b.runNode === 'string' ? b.runNode : null,
      source: typeof b.runId === 'string' ? 'funnel' : clientId != null ? 'link' : 'site',
    }, now)
    if (isErr(r)) return json({ error: r.error }, r.status)
    const token = process.env.TELEGRAM_BOT_TOKEN
    if (token) await notifyAdminsNewBooking(new Api(token), process.env.TELEGRAM_CHAT_ID ? Number(process.env.TELEGRAM_CHAT_ID) : null, r.booking, repo).then((n) => { if (n.failed.length) console.error('booking: not delivered to', n.failed.join(', '), '(they must start the bot)') }).catch((e) => console.error('booking notify failed', e instanceof Error ? e.message : e))
    return json({ ok: true, id: r.booking.id, starts_at: r.booking.starts_at, ref: r.client.id })
  }
  return json({ error: 'Unknown action' }, 400)
}
