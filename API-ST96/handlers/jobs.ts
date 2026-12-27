/// <reference types="node" />
import { Api } from 'grammy'
import { resumeBooking, resumeRun } from '../../crm/server/funnels/engine.js'
import { telegramOut } from '../../st96_leads_bot/bot/telegramOut.js'
import { supabaseRepo } from '../../crm/server/repo.js'
import { tickBroadcasts } from '../../crm/server/broadcasts.js'
import { tickBookingReminders } from '../../crm/server/booking/notify.js'
import { agentDeps } from '../../st96_leads_bot/Consalt-agent/deps.js'
import { tickAgentTasks } from '../../st96_leads_bot/Consalt-agent/engine.js'
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { reconcileIndividualPaidOrders } from '../../crm/server/paymentConfirm.js'

export const config = { runtime: 'edge' }

// Выполняет отложенные шаги воронок. Вызывается каждую минуту расписанием в базе (pg_cron).
// Эндпоинт безопасно открыт: он только доводит до конца уже запланированные задачи и ничего не принимает на вход.
export default async function handler(req: Request) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const token = process.env.TELEGRAM_BOT_TOKEN
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !key) return new Response('Server not configured', { status: 500 })
  // Воркер писем и документов (/api/mail): расписание для него нет, вызываем из каждого тика.
  // Секрет берём тот же, что проверяет сам воркер (MAIL_WORKER_SECRET, иначе CRON_SECRET).
  const mailWorkerSecret = process.env.MAIL_WORKER_SECRET || process.env.CRON_SECRET
  // Адрес воркера — только публичный домен, не req.url: за nginx на VPS Host подменяется на закрытый
  // origin (st96.vercel.app, закрыт Vercel Authentication), и запрос по нему уходит на страницу входа
  // вместо функции (тику приходит 200 от чужой страницы). Через st96.by nginx добавляет bypass-заголовок.
  // В preview-сборках воркер не запускаем: их тик никто по расписанию не вызывает.
  const mailWorkerUrl = mailWorkerSecret && process.env.VERCEL_ENV === 'production' ? 'https://st96.by/api/mail' : undefined

  // Работа (рассылка, шаги агента с вызовами модели) может занять больше 25 с, а edge-функция обязана начать ответ раньше:
  // отдаём ответ сразу, пробел в начале JSON допустим, результат дописываем по окончании.
  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(enc.encode(' '))
      try {
        controller.enqueue(enc.encode(JSON.stringify(await runTick(token, url, key, mailWorkerUrl))))
      } catch (e) {
        console.error('jobs tick failed', e instanceof Error ? e.message : e)
        controller.enqueue(enc.encode(JSON.stringify({ error: 'tick failed' })))
      }
      controller.close()
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/json' } })
}

async function runTick(token: string, url: string, key: string, mailWorkerUrl?: string) {
  // Воркер писем запускаем в начале тика и не ждём: тики идут строго раз в минуту, поэтому
  // запуски воркера не накладываются друг на друга, пока он укладывается в минуту.
  const mailWorker = triggerMailWorker(mailWorkerUrl)
  const repo = supabaseRepo(url, key)
  const env = { repo, out: telegramOut(new Api(token), repo, process.env.TELEGRAM_CHAT_ID ? Number(process.env.TELEGRAM_CHAT_ID) : null) }
  const jobs = await repo.claimJobs(20)
  let done = 0
  let failed = 0
  for (const job of jobs) {
    try {
      if (job.kind === 'resume_run') await resumeRun(env, String(job.payload.runId))
      if (job.kind === 'booking_resume') await resumeBooking(env, String(job.payload.runId), job.payload.handle === 'confirmed' ? 'confirmed' : 'declined')
      await repo.finishJob(job.id)
      done++
    } catch (e) {
      console.error('job failed', job.id, e instanceof Error ? e.message : e)
      await repo.finishJob(job.id, e instanceof Error ? e.message : String(e)).catch(() => undefined)
      failed++
    }
  }
  let broadcast = { sent: 0, failed: 0 }
  try {
    broadcast = await tickBroadcasts({ repo, api: new Api(token) }, 100)
  } catch (e) {
    console.error('broadcast tick failed', e instanceof Error ? e.message : e)
  }
  let reminders = 0
  try {
    reminders = await tickBookingReminders({ repo, api: new Api(token) })
  } catch (e) {
    console.error('reminders failed', e instanceof Error ? e.message : e)
  }
  let agent = { ran: 0 }
  try {
    agent = await tickAgentTasks(await agentDeps(repo, new Api(token), process.env))
  } catch (e) {
    console.error('agent tick failed', e instanceof Error ? e.message : e)
  }
  // Добор автоподтверждения оплаченных физлиц: если при оплате RPC не прошёл по сети,
  // заказ остался paid без доступа — повторяем попытку (юрлиц не трогаем).
  let payments = 0
  try {
    const db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
    payments = await reconcileIndividualPaidOrders(db)
  } catch (e) {
    console.error('payments reconcile failed', e instanceof Error ? e.message : e)
  }
  return { claimed: jobs.length, done, failed, broadcast, agent, reminders, payments, mail: await mailWorker }
}

/** Вызов воркера /api/mail (письма клиенту/админам, PDF счётов и актов). Никогда не бросает.
 *  Ждём не дольше 25 с: зависший SMTP не должен держать тик открытым — воркер доработает сам. */
async function triggerMailWorker(mailWorkerUrl: string | undefined): Promise<Record<string, unknown> | string | null> {
  if (!mailWorkerUrl) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), 25000)
  })
  try {
    return await Promise.race([
      fetch(mailWorkerUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + (process.env.MAIL_WORKER_SECRET || process.env.CRON_SECRET) },
      }).then(async (res) => {
        // Ждём именно JSON воркера: страница входа или иная заглушка с кодом 200 — не результат.
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
        if (!res.ok || !body) console.error('mail worker bad response', res.status, !!body)
        return res.ok && body ? body : 'http_' + res.status
      }),
      timeout,
    ])
  } catch (e) {
    console.error('mail worker trigger failed', e instanceof Error ? e.message : e)
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}
