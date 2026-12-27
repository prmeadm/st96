/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import { Bot } from 'grammy'
import { dbSchema } from '../../crm/server/env.js'
import { byKey, outboxVars, replaceVars, stripVars } from '../../crm/server/emailTemplates.js'
import { renderPdf, type PdfKind } from '../../crm/server/cabinet/pdf.js'
import { resolveOrderLines, lineDisplayTitle } from '../../crm/server/cabinet/orderLines.js'

export const config = { runtime: 'nodejs' }

// Vercel Node-runtime функции не поддерживают web-сигнатуру Request/Response:
// обработчик должен быть классическим (req, res).
type NodeReq = { method?: string; headers: Record<string, string | string[] | undefined> }
type NodeRes = { status: (code: number) => { json: (body: unknown) => void } }

const send = (res: NodeRes, status: number, body: unknown) => res.status(status).json(body)

type OutboxRow = {
  id: number
  to_email: string | null
  template: string
  payload: Record<string, unknown>
  attempts: number
}

const subjectFor = (template: string, payload: Record<string, unknown>) => {
  const n = typeof payload.order_number === 'string' ? payload.order_number : ''
  if (template === 'order_created') return 'Заявка ' + n + ' создана — ST96'
  if (template === 'invoice_ready') return 'Счёт по заявке ' + n + ' готов — ST96'
  if (template === 'paid') return 'Оплата по заявке ' + n + ' подтверждена — ST96'
  if (template === 'docs_ready') return 'Документы по заявке ' + n + ' готовы — ST96'
  if (template === 'renewal_soon') return 'Пакет продлится автоматически — ST96'
  if (template === 'expired') return 'Заявка ' + n + ' отменена — ST96'
  if (template === 'agent_lead') return 'Новая заявка с сайта — ' + (typeof payload.agent_name === 'string' ? payload.agent_name : 'AI-агент')
  if (template === 'agent_summary') return 'Сводка работы AI-агента — ' + (typeof payload.agent_name === 'string' ? payload.agent_name : 'AI-агент')
  if (template === 'staff_invite') return 'Доступ в админ-панель ST96'
  if (template === 'admin_order_created') return 'Новая заявка ' + n + ' — ST96'
  if (template === 'admin_payment_received') return 'Поступила оплата по заявке ' + n + ' — ST96'
  return 'ST96 — уведомление'
}

const unescapeEntities = (v: string): string =>
  v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

const textFor = (template: string, payload: Record<string, unknown>) => {
  const n = typeof payload.order_number === 'string' ? payload.order_number : ''
  const amount = payload.amount != null ? String(payload.amount) + ' ' + String(payload.currency || 'BYN') : ''
  if (template === 'order_created') {
    const items = typeof payload.items_text === 'string' && payload.items_text ? '\n' + payload.items_text + '\n' : ''
    return 'Здравствуйте!\n\nЗаявка ' + n + ' создана на сумму ' + amount + '.\n' + items + 'Счёт и документы появятся в личном кабинете: /cabinet → «Документы».\n\nST96'
  }
  if (template === 'invoice_ready') return 'Счёт по заявке ' + n + ' готов. Откройте личный кабинет: /cabinet → «Документы».\n\nST96'
  if (template === 'paid') {
    const items = typeof payload.items_text === 'string' && payload.items_text ? '\n' + payload.items_text + '\n' : ''
    return 'Оплата по заявке ' + n + ' подтверждена, пакет активирован.\n' + items + '\nST96'
  }
  if (template === 'docs_ready') return 'Акт и закрывающие документы по заявке ' + n + ' готовы в кабинете.\n\nST96'
  if (template === 'renewal_soon') return 'Пакет продлится автоматически, заявка и счёт уже в кабинете.\n\nST96'
  if (template === 'expired') return 'Заявка ' + n + ' отменена: срок оплаты истёк. Пакет не продлён, документы аннулированы.\n\nST96'
  if (template === 'agent_lead') {
    // payload экранирован для HTML-версии; в тексте показываем исходные символы
    return 'Новая заявка с сайта ' + String(payload.site_url || '') + '\n\nИмя: ' + unescapeEntities(String(payload.lead_name || '—')) +
      '\nКонтакт: ' + unescapeEntities(String(payload.contact || '—')) + '\nКонтекст: ' + unescapeEntities(String(payload.context || '—')) +
      '\nСтраница: ' + unescapeEntities(String(payload.page || '—')) + '\n\nЗаявка сохранена в кабинете ST96.'
  }
  if (template === 'agent_summary') {
    return 'Сводка работы AI-агента «' + unescapeEntities(String(payload.agent_name || 'AI-агент')) + '»' +
      (payload.site_url ? ' на сайте ' + String(payload.site_url) : '') + ':\n\n' +
      unescapeEntities(String(payload.summary_text || ''))
  }
  if (template === 'staff_invite') return 'Здравствуйте!\n\nВам выдан доступ в админ-панель ST96.\nЛогин: ' + (payload.email || '') + '\nПароль: ' + (payload.password || '') + '\nОткройте: ' + (payload.admin_url || 'https://st96.by/admin') + '\n\nST96'
  if (template === 'admin_order_created') return 'Новая заявка ' + n + '.\nКлиент: ' + (payload.client || '—') + '\nУслуга: ' + (payload.service || '—') + '\nСумма: ' + amount + '\nПлательщик: ' + (payload.payer_type || '') + '\nДальше: ' + (payload.next_step || '') + '\nОткройте: ' + (payload.admin_url || 'https://st96.by/admin/support')
  if (template === 'admin_payment_received') return 'Поступила оплата по заявке ' + n + '.\nКлиент: ' + (payload.client || '—') + '\nУслуга: ' + (payload.service || '—') + '\nСумма: ' + amount + '\nДальше: ' + (payload.next_step || '') + (payload.warning ? '\n' + payload.warning : '') + (payload.amount_mismatch ? '\n' + payload.amount_mismatch : '') + '\nОткройте: ' + (payload.admin_url || 'https://st96.by/admin/payments')
  return 'Откройте личный кабинет ST96: /cabinet'
}

export default async function handler(req: NodeReq, res: NodeRes) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' })
  // Vercel Cron передаёт Authorization: Bearer <CRON_SECRET>; вручную можно слать MAIL_WORKER_SECRET.
  const secret = process.env.MAIL_WORKER_SECRET || process.env.CRON_SECRET
  if (!secret) return send(res, 503, { error: 'Mail worker is not configured' })
  const rawAuth = req.headers['authorization']
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || ''
  const auth = authHeader.replace(/^Bearer\s+/i, '')
  if (auth !== secret) return send(res, 401, { error: 'Unauthorized' })

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const user = process.env.MAILRU_SMTP_USER
  const pass = process.env.MAILRU_SMTP_PASSWORD
  if (!url || !key || !user || !pass) return send(res, 503, { error: 'Mail is not configured' })

  const db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: rows } = await db
    .from('email_outbox')
    .select('id, to_email, template, payload, attempts')
    .in('status', ['queued', 'failed'])
    .lt('attempts', 5)
    .order('created_at', { ascending: true })
    .limit(20)

  // Шаблоны писем: переопределения из админки, иначе дефолты ST96.
  const { data: tplRows } = await db.from('email_templates').select('key, subject, html')
  const tpl = new Map<string, { subject: string; html: string }>()
  for (const t of (tplRows ?? []) as { key: string; subject: string; html: string }[]) tpl.set(t.key, t)

  const transporter = nodemailer.createTransport({
    host: 'smtp.mail.ru',
    port: 465,
    secure: true,
    auth: { user, pass },
  })
  const from = process.env.MAIL_FROM || user
  let sent = 0
  let failed = 0

  for (const row of (rows ?? []) as OutboxRow[]) {
    if (!row.to_email) {
      await db.from('email_outbox').update({ status: 'skipped' }).eq('id', row.id)
      continue
    }
    try {
      const def = byKey(row.template)
      const ov = tpl.get(row.template)
      const vars = outboxVars(row.payload)
      const html = stripVars(replaceVars((ov ? ov.html : def?.html) ?? '', vars))
      const subject = stripVars(replaceVars((ov && ov.subject ? ov.subject : def?.subject) ?? '', vars)).trim() || subjectFor(row.template, row.payload)
      await transporter.sendMail({
        from: 'ST96 <' + from + '>',
        to: row.to_email,
        subject,
        text: textFor(row.template, row.payload),
        ...(html ? { html } : {}),
      })
      await db.from('email_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), attempts: row.attempts + 1 }).eq('id', row.id)
      if (row.template === 'agent_lead' && typeof row.payload?.lead_id === 'string') {
        await db.from('sale_agent_deliveries')
          .update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null })
          .eq('lead_id', row.payload.lead_id).eq('channel', 'email').eq('status', 'pending').eq('target', row.to_email)
      }
      sent += 1
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 500) : 'send failed'
      const attempts = row.attempts + 1
      await db.from('email_outbox').update({ status: attempts >= 5 ? 'failed' : 'queued', attempts, last_error: message }).eq('id', row.id)
      if (row.template === 'agent_lead' && attempts >= 5 && typeof row.payload?.lead_id === 'string') {
        await db.from('sale_agent_deliveries')
          .update({ status: 'failed', last_error: message })
          .eq('lead_id', row.payload.lead_id).eq('channel', 'email').eq('status', 'pending').eq('target', row.to_email)
      }
      failed += 1
    }
  }

  // Telegram-уведомления из той же очереди (renewal_soon / expired).
  let tgSent = 0
  let tgFailed = 0
  const botToken = process.env.TELEGRAM_BOT_TOKEN
  if (botToken) {
    const { data: tgRows } = await db
      .from('telegram_outbox')
      .select('id, tg_user_id, template, payload, attempts')
      .eq('status', 'queued')
      .lt('attempts', 5)
      .order('created_at', { ascending: true })
      .limit(20)
    if (tgRows?.length) {
      const bot = new Bot(botToken)
      for (const row of tgRows as { id: string; tg_user_id: number; template: string; payload: Record<string, unknown>; attempts: number }[]) {
        const n = typeof row.payload.order_number === 'string' ? row.payload.order_number : ''
        const text = row.template === 'expired'
          ? 'Заявка ' + n + ' отменена: срок оплаты истёк. Пакет не продлён. Документы аннулированы.\n\nST96'
          : row.template === 'paid'
            ? 'Оплата по заявке ' + n + ' подтверждена, пакет активирован. Документы в кабинете ST96.'
            : 'Пакет продлится автоматически. Заявка и счёт уже в кабинете ST96.'
        try {
          await bot.api.sendMessage(row.tg_user_id, text)
          await db.from('telegram_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), attempts: row.attempts + 1 }).eq('id', row.id)
          tgSent += 1
        } catch (e) {
          const message = e instanceof Error ? e.message.slice(0, 500) : 'send failed'
          const attempts = row.attempts + 1
          await db.from('telegram_outbox').update({ status: attempts >= 5 ? 'failed' : 'queued', attempts, last_error: message }).eq('id', row.id)
          tgFailed += 1
        }
      }
    }
  }
  // Документы: рендер PDF и письмо с вложением (счёт/акт/чек).
  let docSent = 0
  let docFailed = 0
  const { data: docRows } = await db
    .from('document_outbox')
    .select('id, document_id, attempts')
    .in('status', ['queued', 'failed'])
    .lt('attempts', 5)
    .order('created_at', { ascending: true })
    .limit(10)
  for (const d of (docRows ?? []) as { id: string; document_id: string; attempts: number }[]) {
    try {
      const { data: docRaw } = await db
        .from('billing_documents')
        .select('id, client_id, kind, number, status, amount, currency, order_id, issued_at, file_path')
        .eq('id', d.document_id)
        .maybeSingle()
      const doc = docRaw as {
        id: string
        client_id: string
        kind: PdfKind
        number: string
        status: string
        file_path: string | null
        amount: number
        currency: string
        order_id: string | null
        issued_at: string | null
      } | null
      if (!doc || doc.status === 'void') {
        await db.from('document_outbox').update({ status: 'failed', last_error: 'document_missing_or_void' }).eq('id', d.id)
        docFailed += 1
        continue
      }
      const [{ data: orderRaw }, { data: clientRaw }] = await Promise.all([
        doc.order_id
          ? db.from('orders').select('id, number, payer_type, buyer, created_at, expires_at').eq('id', doc.order_id).maybeSingle()
          : Promise.resolve({ data: null }),
        db.from('clients').select('name, company, email, phone, legal_name, unp, legal_address, bank_details, contact_position, contact_name, language').eq('id', doc.client_id).maybeSingle(),
      ])
      const order = orderRaw as {
        id: string
        number: string
        payer_type: 'individual' | 'legal'
        buyer: Record<string, unknown> | null
        created_at: string
        expires_at: string | null
      } | null
      const client = (clientRaw || {}) as {
        name: string | null
        company: string | null
        email: string | null
        phone: string | null
        legal_name: string | null
        unp: string | null
        legal_address: string | null
        bank_details: string | null
        contact_position?: string | null
        contact_name?: string | null
        language?: string | null
      }
      if (!client.email) {
        await db.from('document_outbox').update({ status: 'failed', last_error: 'no_client_email', attempts: d.attempts + 1 }).eq('id', d.id)
        docFailed += 1
        continue
      }
      const lines = order ? await resolveOrderLines(db, order.id) : []
      const rawItems = lines.length
        ? lines.map((l) => ({ title: lineDisplayTitle(l), quantity: l.quantity, amount: l.amount, credits: l.credits }))
        : [{ title: 'Услуги ST96', quantity: 1, amount: Number(doc.amount), credits: null }]
      const bytes = await renderPdf({
        kind: doc.kind,
        number: doc.number,
        date: doc.issued_at ? new Date(doc.issued_at) : new Date(),
        orderNumber: order?.number || '—',
        amount: Number(doc.amount),
        currency: doc.currency || 'BYN',
        payerType: order?.payer_type || 'individual',
        buyer: (order?.buyer || {}) as Record<string, unknown>,
        client,
        items: rawItems,
        expiresAt: order?.expires_at || null,
        language: client.language === 'en' ? 'en' : 'ru',
      })
      // Сохраняем PDF в хранилище и помечаем документ выставленным, чтобы в кабинете он стал
      // «Готов», а не висел «Готовится». Уже готовый файл не перегенерируем; аннулированный
      // (void) документ не «воскрешаем». Письмо клиенту от этого сохранения не зависит: при сбое
      // хранилища оно всё равно уходит, а PDF доступен в кабинете по запросу.
      let docVoided = false
      if (!(doc.status === 'issued' && doc.file_path)) {
        try {
          const path = 'clients/' + doc.client_id + '/' + new Date().getFullYear() + '/' + doc.kind + '-' + doc.id + '.pdf'
          const { error: uploadError } = await db.storage.from('documents').upload(path, bytes, { contentType: 'application/pdf', upsert: true })
          if (uploadError) throw new Error('pdf_upload_failed')
          const { data: upd, error: updError } = await db
            .from('billing_documents')
            .update({ status: 'issued', file_path: path, issued_at: doc.issued_at || new Date().toISOString() })
            .eq('id', doc.id)
            .neq('status', 'void')
            .select('id')
          if (updError) throw new Error('pdf_meta_update_failed')
          // 0 строк: документ аннулировали, пока он был в очереди, — письмо по нему не отправляем.
          if (!upd?.length) docVoided = true
        } catch (e) {
          console.error('document pdf save failed', doc.id, e instanceof Error ? e.message : e)
        }
      }
      if (docVoided) {
        await db.from('document_outbox').update({ status: 'failed', last_error: 'document_missing_or_void' }).eq('id', d.id)
        docFailed += 1
        continue
      }
      await transporter.sendMail({
        from: 'ST96 <' + from + '>',
        to: client.email,
        replyTo: 'support@st96.by',
        subject: 'Документ ' + doc.number + ' — ST96',
        text: 'Здравствуйте!\n\nВо вложении документ ' + doc.number + ' по заявке ' + (order?.number || '—') + '.\n\nST96',
        attachments: [{ filename: doc.number + '.pdf', content: Buffer.from(bytes) }],
      })
      await db
        .from('document_outbox')
        .update({ status: 'rendered', rendered_at: new Date().toISOString(), attempts: d.attempts + 1, last_error: null })
        .eq('id', d.id)
      docSent += 1
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 500) : 'render failed'
      const attempts = d.attempts + 1
      await db.from('document_outbox').update({ status: attempts >= 5 ? 'failed' : 'queued', attempts, last_error: message }).eq('id', d.id)
      docFailed += 1
    }
  }

  return send(res, 200, { sent, failed, tg_sent: tgSent, tg_failed: tgFailed, doc_sent: docSent, doc_failed: docFailed })
}
