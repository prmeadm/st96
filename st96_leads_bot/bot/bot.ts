import { Bot, type Context } from 'grammy'
import type { ClientRow, MessageInsert, Repo } from '../../crm/server/repo.js'
import { ingestGroupMessage } from '../../crm/server/leads/ingest.js'
import { handleTopicMessage, relayToAdmins, sendTemplate } from './dialog.js'
import { fill, handleClick, startFunnel, type Env } from '../../crm/server/funnels/engine.js'
import { pickFunnel } from '../../crm/server/funnels/triggers.js'
import { telegramOut } from './telegramOut.js'
import { isWorkingTime, offhoursTextFromFunnels } from '../../crm/server/workingHours.js'
import { notifyClientDecision } from '../../crm/server/booking/notify.js'
import { bookingUrlFor } from '../../crm/server/booking/schedule.js'
import { decideBooking, loadDirectAdmins } from '../../crm/server/booking/service.js'
import { shortDate, T, type Lang } from './texts.js'
import { verifySiteRef } from './siteRef.js'
import { isErr } from '../../crm/server/result.js'

const ACK_EVERY_MS = 12 * 3600 * 1000
/** В действующем диалоге напоминание о графике — не чаще раза в 12 часов */
const OFFHOURS_REPEAT_MS = 12 * 3600 * 1000

type From = NonNullable<Context['from']>

const langOf = (from: From): Lang => (from.language_code?.toLowerCase().startsWith('en') ? 'en' : 'ru')
const fullName = (f: From) => [f.first_name, f.last_name].filter(Boolean).join(' ')

/** Переход из формы сайта (/start site_<токен>, см. siteRef): привязываем Telegram к клиенту, созданному заявкой, чтобы не плодить дубль. */
export async function linkLeadClient(repo: Repo, from: From, clientId: string) {
  const c = await repo.findClientById(clientId)
  if (!c || c.tg_user_id) return
  if (await repo.findClient({ tgUserId: from.id })) return
  const byName = !c.tg_username && from.username ? await repo.findClient({ username: from.username }) : null
  await repo.updateClient(c.id, { tg_user_id: from.id, ...(c.tg_username || byName || !from.username ? {} : { tg_username: from.username }) })
}

/** Клиент по Telegram id; если заявка со стенда или сайта уже есть с таким ником, привязываем к ней. */
export async function ensureClient(repo: Repo, from: From, source?: string): Promise<{ client: ClientRow; isNew: boolean; prevSeen: string | null }> {
  let client = await repo.findClient({ tgUserId: from.id })
  let isNew = false
  if (!client && from.username) {
    const byName = await repo.findClient({ username: from.username })
    if (byName && !byName.tg_user_id) {
      await repo.updateClient(byName.id, { tg_user_id: from.id })
      client = { ...byName, tg_user_id: from.id }
    }
  }
  if (!client) {
    client = await repo.insertClient({
      tg_user_id: from.id, tg_username: from.username ?? null, name: fullName(from) || null, language: langOf(from), source: source ?? 'bot',
    })
    isNew = true
  }
  const prevSeen = client.last_seen_at ?? null
  const patch: Partial<ClientRow> & { last_seen_at: string } = { last_seen_at: new Date().toISOString() }
  if (from.username && !client.tg_username) patch.tg_username = from.username
  if (!client.name && fullName(from)) patch.name = fullName(from)
  await repo.updateClient(client.id, patch)
  return { client: { ...client, ...patch }, isNew, prevSeen }
}

/** Окно, в котором повторный старт с сайта (/start site_ повторно) воронку не перезапускает. */
export const SITE_START_LOCK_MS = 10 * 60 * 1000

/** /start site_<token>: не перезапускаем воронку, если она стартовала только что (повторное нажатие ссылки) */
export type StartGuard = 'link'

/**
 * Общий вход в стартовую воронку: /start в боте.
 * Привязка к клиенту из заявки, клиент, сброс диалога с человеком и прежней воронки, запуск воронки по payload.
 */
export async function beginStart(
  repo: Repo, env: Env, from: From,
  opts: { payload?: string; leadRef?: string; guard?: StartGuard; logIn?: { chatId: number; text: string; messageId: number | null } },
): Promise<{ client: ClientRow; hasFunnel: boolean; started: boolean; skipped?: 'recent' }> {
  if (opts.leadRef) await linkLeadClient(repo, from, opts.leadRef)
  const { client } = await ensureClient(repo, from, opts.payload ? `bot:${opts.payload}` : 'bot')
  if (opts.logIn) await repo.insertMessage({ client_id: client.id, direction: 'in', kind: 'text', text: opts.logIn.text, tg_chat_id: opts.logIn.chatId, tg_message_id: opts.logIn.messageId })
  const nowMs = env.now ? env.now().getTime() : Date.now()
  const muted = !!client.human_until && Date.parse(client.human_until) > nowMs
  if (opts.guard) {
    const last = await repo.lastRunStartedAt(client.id)
    if (last && nowMs - Date.parse(last) < SITE_START_LOCK_MS) return { client, hasFunnel: true, started: false, skipped: 'recent' }
  }
  const active = await repo.findActiveRun(client.id)
  // Явный /start начинает всё заново: диалог у человека и прежняя воронка закрываются
  if (muted) await repo.updateClient(client.id, { human_until: null })
  if (active) await repo.updateRun(active.id, { status: 'stopped', finished_at: new Date().toISOString() })
  const funnel = pickFunnel(await repo.listPublishedFunnels(), { kind: 'start', payload: opts.payload })
  // Согласие на рассылки клиент уже дал в форме заявки на сайте, отдельный запрос в боте не нужен
  const started = funnel ? (await startFunnel(env, funnel, { ...client, human_until: null })) !== null : false
  return { client: { ...client, human_until: null }, hasFunnel: !!funnel, started }
}

function messageKind(m: NonNullable<Context['message']>): MessageInsert['kind'] {
  if (m.text) return 'text'
  if (m.photo) return 'photo'
  if (m.video || m.video_note) return 'video'
  if (m.voice) return 'voice'
  if (m.audio) return 'audio'
  if (m.document) return 'file'
  return 'other'
}

export function createBot(token: string, repo: Repo, opts: { groupChatId: number | null; now?: () => Date }) {
  const bot = new Bot(token)
  const envFor = (api: Bot['api']): Env => ({ repo, out: telegramOut(api, repo, opts.groupChatId), now: opts.now })
  const clock = () => (opts.now ? opts.now() : new Date())
  const isMuted = (c: ClientRow) => !!c.human_until && Date.parse(c.human_until) > clock().getTime()

  // Telegram может повторить доставку: один update обрабатываем один раз
  bot.use(async (ctx, next) => {
    const t0 = Date.now()
    console.log('update', ctx.update.update_id, Object.keys(ctx.update).filter((k) => k !== 'update_id').join(','), ctx.chat?.type ?? '')
    if (!(await repo.claimUpdate(ctx.update.update_id))) {
      console.log('update duplicate', ctx.update.update_id)
      return
    }
    try {
      await next()
      console.log('update handled', ctx.update.update_id, `${Date.now() - t0}ms`)
    } catch (e) {
      console.error('update failed', ctx.update.update_id, e instanceof Error ? e.stack : e)
      throw e
    }
  })

  // Команды в любом регистре и с опечаткой раскладки: iOS ставит заглавную («/Start»), русская раскладка даёт «/старт».
  // Библиотека различает регистр, и такое сообщение уходило бы как обычный текст, а воронка не запускалась.
  bot.use(async (ctx, next) => {
    const m = ctx.message
    if (m?.text && ctx.chat?.type === 'private') {
      const t = m.text.trim()
      const sl = t.match(/^\/(start|stop|старт|стоп)(@\w+)?(\s[\s\S]*)?$/i)
      const bare = /^(start|старт)$/i.test(t) // слово без слэша тоже считаем запуском
      const cmd = sl ? (/^(start|старт)$/i.test(sl[1]!) ? 'start' : 'stop') : bare ? 'start' : null
      if (cmd) {
        m.text = `/${cmd}${sl?.[3] ?? ''}`
        m.entities = [{ type: 'bot_command', offset: 0, length: cmd.length + 1 }]
      }
    }
    await next()
  })

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private' || !ctx.from) return
    const rawPayload = ctx.match?.trim().slice(0, 64) || undefined
    // Кнопка «Из Telegram» на странице записи: запоминаем ник под одноразовым токеном и сразу сообщаем человеку, без воронки и запроса согласия
    const bk = rawPayload?.match(/^bk_([a-f0-9]{16,32})$/)?.[1]
    if (bk) {
      const en = langOf(ctx.from) === 'en'
      await repo.saveTgLink(bk, { tg_user_id: ctx.from.id, username: ctx.from.username ?? null, first_name: ctx.from.first_name ?? null })
      await ctx.reply(ctx.from.username
        ? (en ? `✅ Done: @${ctx.from.username}. Go back to the booking page, your Telegram username will be filled in automatically.` : `✅ Готово: @${ctx.from.username}. Вернитесь на страницу записи, ник подставится сам.`)
        : (en ? 'You have no public Telegram username. Set one in Telegram: Settings → Username, then tap the button on the booking page again. Or enter your phone number.' : 'У вас в Telegram нет публичного ника. Задайте его в Telegram: Настройки → Имя пользователя, затем снова нажмите кнопку на странице записи. Или укажите телефон.'))
      return
    }
    // tga_<токен>: вход в кабинет через Telegram со страницы /auth. Токен одноразовый, 15 минут;
    // сессию выдаёт Edge API после опроса статуса, бот только подтверждает токен.
    const tga = rawPayload?.match(/^tga_([A-Za-z0-9_-]{16,64})$/)?.[1]
    if (tga) {
      const en = langOf(ctx.from) === 'en'
      const ok = await repo.confirmTelegramAuth(tga, {
        tg_user_id: ctx.from.id,
        username: ctx.from.username ?? null,
        first_name: ctx.from.first_name ?? null,
      })
      await ctx.reply(ok
        ? (en
          ? '✅ Done. Go back to the website — you are being signed in automatically.'
          : '✅ Готово. Вернитесь на сайт — вход выполнится автоматически.')
        : (en
          ? 'The sign-in link has expired or was already used. Open the website and tap "Continue with Telegram" again.'
          : 'Ссылка для входа истекла или уже использована. Откройте сайт и нажмите «Авторизоваться через Telegram» ещё раз.'))
      return
    }
    // cab_<токен>: привязка Telegram к аккаунту кабинета (Google-вход в /cabinet). Токен одноразовый, 15 минут.
    const cab = rawPayload?.match(/^cab_([A-Za-z0-9_-]{16,64})$/)?.[1]
    if (cab) {
      const en = langOf(ctx.from) === 'en'
      const consumed = await repo.useCabinetLink(cab)
      if (!consumed) {
        await ctx.reply(en
          ? 'The link has expired or was already used. Open the client portal and request a new Telegram link.'
          : 'Ссылка истекла или уже использована. Откройте личный кабинет и получите новую ссылку для Telegram.')
        return
      }
      const linked = await repo.linkCabinetTelegram(consumed.user_id, ctx.from.id, ctx.from.username ?? null)
      await ctx.reply(linked
        ? (en
          ? '✅ Done, your Telegram is linked to your client profile. Go back to the portal — or ask right here: the ST96 AI agent will answer your questions, bring in a support specialist if needed and help you pay for the chosen solution in a convenient way.'
          : '✅ Готово, Telegram привязан к профилю клиента. Возвращайтесь в кабинет — или сразу спросите здесь: ИИ-агент ST96 ответит на вопросы, при необходимости подключит специалиста поддержки и поможет оплатить выбранное решение удобным способом.')
        : (en
          ? 'Could not link Telegram: this account is already linked to another client. Contact support.'
          : 'Не удалось привязать Telegram: этот аккаунт уже привязан к другому клиенту. Напишите в поддержку.'))
      return
    }
    // site_<токен>: токен выдаётся только заявке, создавшей карточку. Битый, просроченный или старый с голым id:
    // воронка сайта запускается, но без привязки к карточке
    const siteRef = rawPayload?.match(/^site_([A-Za-z0-9_-]{1,59})$/)?.[1]
    const leadRef = siteRef ? (await verifySiteRef(siteRef, token)) ?? undefined : undefined
    const payload = siteRef ? 'site' : rawPayload
    const { client, hasFunnel, skipped } = await beginStart(repo, envFor(ctx.api), ctx.from, {
      payload, leadRef, guard: siteRef ? 'link' : undefined, logIn: { chatId: ctx.chat.id, text: ctx.message?.text ?? '/start', messageId: ctx.message?.message_id ?? null },
    })
    // Воронки нет или она только что запущена входом на сайте (не перезапускаем): человек всё равно получает ответ
    if (!hasFunnel || skipped) await ctx.reply(T[client.language].welcome, { link_preview_options: { is_disabled: true } })
  })

  // Кнопки быстрых ответов из воронок: fb:<запуск>:<кнопка>[:<блок>]
  bot.callbackQuery(/^fb:([0-9a-f-]{36}):(\w+)(?::([\w-]{1,24}))?$/, async (ctx) => {
    const { client } = await ensureClient(repo, ctx.from)
    const t = T[client.language]
    const run = await repo.getRun(ctx.match[1]!)
    if (!run || run.client_id !== client.id) return void (await ctx.answerCallbackQuery({ text: t.staleButton, show_alert: true }))
    if (isMuted(client)) return void (await ctx.answerCallbackQuery({ text: t.humanOn, show_alert: true }))
    await ctx.answerCallbackQuery()
    // Сразу убираем кнопки ответов у нажатого сообщения (повторное нажатие не запустит ветку дважды), кнопки-ссылки оставляем
    const rows = (ctx.callbackQuery.message?.reply_markup?.inline_keyboard ?? []).map((r) => r.filter((b) => 'url' in b)).filter((r) => r.length)
    await ctx.editMessageReplyMarkup({ reply_markup: rows.length ? { inline_keyboard: rows } : undefined }).catch(() => undefined)
    const r = await handleClick(envFor(ctx.api), client, run, ctx.match[2]!, ctx.match[3])
    if (r === 'stale') await ctx.reply(t.staleButton).catch(() => undefined)
  })

  // Кнопка шаблона в теме клиента (после /shablon): отправляем шаблон тому, чья это тема
  bot.callbackQuery(/^tpl:([0-9a-f-]{36})$/, async (ctx) => {
    const msg = ctx.callbackQuery.message
    if (!opts.groupChatId || !msg || msg.chat.id !== opts.groupChatId || !msg.message_thread_id) return void (await ctx.answerCallbackQuery())
    const client = await repo.findClient({ topicId: msg.message_thread_id })
    const tpl = await repo.getTemplate(ctx.match[1]!)
    if (!client || !tpl) return void (await ctx.answerCallbackQuery({ text: 'Шаблон или клиент не найден' }))
    try {
      await sendTemplate(ctx.api, repo, client, tpl)
      await ctx.answerCallbackQuery({ text: `Отправлено: ${tpl.title}`.slice(0, 190) })
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      await ctx.answerCallbackQuery({ text: `Не доставлено: ${/blocked|deactivated|chat not found/i.test(why) ? 'клиент заблокировал бота' : why}`.slice(0, 190), show_alert: true })
    }
  })

  // Кнопки решения по заявке на встречу в группе администраторов: bk:ok:<id> / bk:no:<id>
  bot.callbackQuery(/^bk:(ok|no):([A-Za-z0-9-]{1,40})$/, async (ctx) => {
    const msg = ctx.callbackQuery.message
    // Решать можно в рабочей группе и в личном чате администратора, которому заявка пришла лично
    const inGroup = !!opts.groupChatId && msg?.chat.id === opts.groupChatId
    const direct = !!msg && msg.chat.type === 'private' && !!ctx.from.username && (await loadDirectAdmins(repo)).includes(ctx.from.username.toLowerCase())
    if (!msg || (!inGroup && !direct)) return void (await ctx.answerCallbackQuery())
    const ok = ctx.match[1] === 'ok'
    const r = await decideBooking(repo, ctx.match[2]!, ok ? 'confirm' : 'reject')
    if (isErr(r)) return void (await ctx.answerCallbackQuery({ text: r.error, show_alert: true }))
    const who = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ')
    const sent = await notifyClientDecision(ctx.api, repo, r.booking).catch(() => false)
    await ctx.answerCallbackQuery({ text: ok ? 'Подтверждено' : 'Отклонено' })
    const text = `${msg.text ?? ''}\n\n${ok ? '✅ Подтвердил' : '✖ Отклонил'}: ${who}${sent ? '. Клиенту отправлено сообщение.' : '. Клиент не в Telegram: свяжитесь вручную.'}`
    await ctx.editMessageText(text, { reply_markup: undefined }).catch(() => undefined)
  })

  bot.command('stop', async (ctx) => {
    if (ctx.chat.type !== 'private' || !ctx.from) return
    const { client } = await ensureClient(repo, ctx.from)
    await repo.updateClient(client.id, { opted_out_at: new Date().toISOString() })
    await ctx.reply(T[client.language].stopped)
  })

  // /balance: сколько кредитов осталось (пакеты и докупки) и расход Sale AI-агентов за сегодня.
  bot.command('balance', async (ctx) => {
    if (ctx.chat.type !== 'private' || !ctx.from) return
    const { client } = await ensureClient(repo, ctx.from)
    const t = T[client.language]
    const { modules, usage_today } = await repo.clientCreditsOverview(client.id)
    if (!modules.length) {
      // Ни пакета, ни докупки: показываем, где купить; карточке без привязки кабинета — ещё и подсказку про личный кабинет.
      const hint = client.tg_user_id ? '' : `\n${t.balanceLinkHint}`
      await ctx.reply(`${t.balanceNone}${hint}`, { link_preview_options: { is_disabled: true } })
      return
    }
    const lines: string[] = [t.balanceHeader]
    for (const m of modules) {
      if (m.kind === 'package') lines.push(t.balancePackage(m.title, m.credits_left, m.credits_limit, shortDate(m.period_end!)))
      else lines.push(t.balanceTopup(m.credits_left))
    }
    lines.push(t.balanceUsage(usage_today.messages, usage_today.credits))
    lines.push(t.balanceCabinet)
    await ctx.reply(lines.join('\n'), { link_preview_options: { is_disabled: true } })
  })

  // Кнопки согласия из старых сообщений бота (теперь бот их не присылает) продолжают работать
  bot.callbackQuery(/^consent:(yes|no)$/, async (ctx) => {
    const { client } = await ensureClient(repo, ctx.from)
    const t = T[client.language]
    if (ctx.match[1] === 'yes') {
      await repo.updateClient(client.id, { consent_at: new Date().toISOString(), opted_out_at: null })
      await ctx.answerCallbackQuery()
      await ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => undefined)
      await ctx.reply(t.agreed)
    } else {
      await ctx.answerCallbackQuery()
      await ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => undefined)
      await ctx.reply(t.declined)
    }
  })

  bot.on('message', async (ctx) => {
    const m = ctx.message
    if (ctx.chat.type === 'private') {
      if (!ctx.from) return
      const { client, prevSeen } = await ensureClient(repo, ctx.from)
      await repo.insertMessage({
        client_id: client.id, direction: 'in', kind: messageKind(m), text: m.text ?? m.caption ?? null,
        tg_chat_id: ctx.chat.id, tg_message_id: m.message_id,
      })
      if (opts.groupChatId) {
        try {
          await relayToAdmins(ctx.api, repo, opts.groupChatId, client, ctx.chat.id, m.message_id)
        } catch (e) {
          // Тема не создалась (нет прав, темы выключены): сообщение не должно потеряться
          console.error('relay failed', e instanceof Error ? e.message : e)
          await ctx.api
            .sendMessage(opts.groupChatId, `Сообщение от ${client.name ?? 'клиента'}${client.tg_username ? ` (@${client.tg_username})` : ''}: ${m.text ?? m.caption ?? '[вложение]'}`)
            .catch(() => undefined)
        }
      }
      const muted = isMuted(client)
      // Диалог уже у человека: бот молчит, но вне рабочих часов раз в 12 часов напоминает о графике —
      // текстом из блока «Передать человеку» (его правят в конструкторе воронки)
      if (muted) {
        if ((m.text ?? m.caption ?? '').trim() && !isWorkingTime(clock())) {
          try {
            const raw = offhoursTextFromFunnels(await repo.listPublishedFunnels(), client.language)
            // {запись} в тексте — персональная ссылка по токену (без UUID клиента в URL)
            const book = /\{запись\}|\{booking\}/i.test(raw) ? await bookingUrlFor(repo, client.id) : undefined
            const reply = fill(raw, client, {}, book)
            const last = await repo.lastOutboundAt(client.id, reply)
            if (!last || clock().getTime() - Date.parse(last) > OFFHOURS_REPEAT_MS) {
              await ctx.reply(reply, { link_preview_options: { is_disabled: true } })
              await repo.insertMessage({ client_id: client.id, direction: 'out', kind: 'text', text: reply, tg_chat_id: ctx.chat.id, tg_message_id: null })
            }
          } catch (e) {
            console.error('offhours reply failed', e instanceof Error ? e.message : e)
          }
        }
        return
      }
      // Консультант отвечает на весь свободный текст; клиента с активным проектом (и оплаченным пакетом)
      // подхватывает агент поддержки — worker решает по project_id и активному периоду, кого звать.
      // Если активных проектов больше одного — project_id не проставляем, worker сам уточнит, в какой вносить правку.
      const activeProjects = (await repo.listProjectsByClient(client.id)).filter((p) => p.status === 'active')
      const reqText = m.text ?? m.caption ?? ''
      const voiceFileId = m.voice?.file_id ?? null
      // Проект: один активный — его; несколько — запомненный клиентом выбор, иначе null (worker уточнит).
      let projectId = activeProjects.length === 1 ? activeProjects[0].id : null
      if (projectId == null && client.selected_project_id && activeProjects.some((p) => p.id === client.selected_project_id)) {
        projectId = client.selected_project_id
      }
      // Вложения клиента (фото/документ/музыка) — материал для правок.
      const attachments: { kind: 'photo' | 'document' | 'audio'; file_id: string; file_name?: string | null; mime_type?: string | null; caption?: string | null }[] = []
      if (m.photo && m.photo.length) attachments.push({ kind: 'photo', file_id: m.photo[m.photo.length - 1].file_id, caption: m.caption ?? null })
      if (m.audio) attachments.push({ kind: 'audio', file_id: m.audio.file_id, file_name: m.audio.file_name ?? null, mime_type: m.audio.mime_type ?? null, caption: m.caption ?? null })
      if (m.document) attachments.push(m.document.mime_type?.startsWith('audio/') ? { kind: 'audio', file_id: m.document.file_id, file_name: m.document.file_name ?? null, mime_type: m.document.mime_type ?? null, caption: m.caption ?? null } : { kind: 'document', file_id: m.document.file_id, file_name: m.document.file_name ?? null, mime_type: m.document.mime_type ?? null, caption: m.caption ?? null })
      // Без шаблонного «Принял!»: отвечает консультант или агент (worker), как живой сотрудник.
      if (reqText.trim() || voiceFileId || attachments.length) {
        await repo.insertSupportJob({ client_id: client.id, project_id: projectId, message_id: m.message_id, request_text: reqText, voice_file_id: voiceFileId, attachments_json: attachments.length ? attachments : null })
      } else if (!prevSeen || Date.now() - Date.parse(prevSeen) > ACK_EVERY_MS) {
        // Вложение без текста (стикер, видео и т.п.) — короткий аск, не чаще раза в 12 часов
        await ctx.reply(T[client.language].ack)
      }
      return
    }
    if (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') {
      if (opts.groupChatId !== ctx.chat.id) console.log('group message ignored: chat', ctx.chat.id, ctx.chat.title, 'expected', opts.groupChatId)
    }
    if ((ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') && opts.groupChatId === ctx.chat.id) {
      const text = m.text ?? m.caption ?? ''
      if (m.is_topic_message && m.message_thread_id) {
        const hasContent = !!(m.text || m.photo || m.video || m.video_note || m.voice || m.audio || m.document || m.sticker || m.animation)
        await handleTopicMessage(ctx.api, repo, opts.groupChatId, {
          threadId: m.message_thread_id, messageId: m.message_id, text, hasContent, fromId: ctx.from?.id ?? null,
          fromName: ctx.from ? fullName(ctx.from) : '', fromIsBot: ctx.from?.is_bot ?? false,
        })
        return
      }
      const rep = m.reply_to_message
      await ingestGroupMessage(repo, {
        chatId: ctx.chat.id, messageId: m.message_id, text, fromId: ctx.from?.id ?? null,
        fromName: ctx.from ? fullName(ctx.from) : '', fromIsBot: ctx.from?.is_bot ?? false,
        reply: rep ? { messageId: rep.message_id, text: rep.text ?? rep.caption ?? '' } : null,
      })
    }
  })

  bot.catch((err) => console.error('bot error', err.error instanceof Error ? err.error.message : err.error))
  return bot
}
