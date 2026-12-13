import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { supabase } from '../supabase'
import { callApi } from '../api'
import { Icon } from '../ui/Icon'
import { EMAIL_GROUP_TITLES, EMAIL_TEMPLATES, PREVIEW_VARS, byKey, replaceVars, type EmailTemplateDef } from '../../server/emailTemplates'
import './emails.css'

type Override = { key: string; subject: string; html: string }

const draftFor = (key: string, m: Record<string, Override>) => {
  const d = byKey(key) ?? EMAIL_TEMPLATES[0]!
  const o = m[key]
  return { subject: o ? o.subject : d.subject, html: o ? o.html : d.html, def: d }
}

export default function EmailsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [rows, setRows] = useState<Record<string, Override>>({})
  const [sel, setSel] = useState(EMAIL_TEMPLATES[0]!.key)
  const [subject, setSubject] = useState('')
  const [html, setHtml] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const t = byKey(sel) ?? EMAIL_TEMPLATES[0]!
  const ov = rows[sel]

  const load = async () => {
    const { data } = await supabase.from('email_templates').select('key, subject, html')
    const m: Record<string, Override> = {}
    for (const r of (data ?? []) as Override[]) m[r.key] = r
    setRows(m)
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    const d = draftFor(sel, rows)
    setSubject(d.subject)
    setHtml(d.html)
  }, [sel, rows])

  const groups = useMemo(() => {
    const m: Record<string, EmailTemplateDef[]> = {}
    for (const x of EMAIL_TEMPLATES) (m[x.group] ??= []).push(x)
    return m
  }, [])

  const pick = (key: string) => { setSel(key); setMsg(''); setErr('') }

  const save = async () => {
    if (!subject.trim()) { setErr('Тема письма не может быть пустой'); setMsg(''); return }
    setBusy(true); setErr(''); setMsg('')
    try {
      const { error } = await supabase.from('email_templates').upsert({ key: t.key, subject: subject.trim(), html }, { onConflict: 'key' })
      if (error) throw new Error('Не удалось сохранить шаблон')
      if (t.group === 'auth') {
        const r = await callApi<{ ok?: boolean }>('/api/email-templates', { action: 'apply', key: t.key, subject: subject.trim(), html })
        if (!r.ok) throw new Error(r.error)
      }
      await load()
      setMsg(t.group === 'auth' ? 'Сохранено и применено в Supabase — письма пойдут с новым текстом' : 'Сохранено — воркер почты возьмёт шаблон при следующей отправке')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    if (!window.confirm('Вернуть шаблон ST96 по умолчанию? Текущий текст будет удалён.')) return
    setBusy(true); setErr(''); setMsg('')
    try {
      const { error } = await supabase.from('email_templates').delete().eq('key', t.key)
      if (error) throw new Error('Не удалось вернуть шаблон')
      if (t.group === 'auth') {
        const r = await callApi<{ ok?: boolean }>('/api/email-templates', { action: 'apply', key: t.key, subject: t.subject, html: t.html })
        if (!r.ok) throw new Error('Шаблон в БД сброшен, но в Supabase применить не удалось: ' + r.error)
      }
      await load()
      setMsg('Возвращён шаблон ST96 по умолчанию')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setHtml(await f.text())
    setMsg('Файл загружен в редактор — не забудьте сохранить')
    if (fileRef.current) fileRef.current.value = ''
  }

  const download = () => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = t.key + '.html'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="emails">
      <div className="emhead">
        {!embedded && <h1>Письма</h1>}
        <p>Шаблоны всех писем ST96: редактируйте как код или загружайте готовый HTML. Без правок используется стиль ST96 по умолчанию.</p>
      </div>

      <div className="emw">
        <aside className="emlist" aria-label="Список писем">
          {Object.entries(groups).map(([g, list]) => (
            <div key={g} className="emgroup">
              <div className="emgt">{EMAIL_GROUP_TITLES[g as keyof typeof EMAIL_GROUP_TITLES]}</div>
              {list.map((x) => (
                <button key={x.key} type="button" className={'emitem' + (x.key === sel ? ' on' : '')} onClick={() => pick(x.key)}>
                  <span>{x.title}</span>
                  {rows[x.key] && <em title="Изменён">•</em>}
                </button>
              ))}
            </div>
          ))}
        </aside>

        <section className="emmain">
          <div className="emcard">
            <div className="emtitle">
              <div>
                <h2>{t.title}</h2>
                <p>{t.hint}</p>
              </div>
              <span className={'emtag ' + t.group}>{t.group === 'auth' ? 'авторизация' : 'заказ'}</span>
            </div>

            <label className="emlabel" htmlFor="em-subject">Тема письма</label>
            <input id="em-subject" className="eminput" value={subject} onChange={(e) => setSubject(e.target.value)} />

            <div className="emrow">
              <label className="emlabel" htmlFor="em-code">HTML-код письма</label>
              <div className="emacts">
                <button type="button" className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> Загрузить .html</button>
                <button type="button" className="btn" onClick={download}>Скачать</button>
                <input ref={fileRef} type="file" accept=".html,.htm,.txt,text/html" hidden onChange={onFile} />
              </div>
            </div>
            <textarea id="em-code" className="emcode" spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} />

            <div className="emvars">
              <span>Переменные:</span>
              {t.variables.length === 0 && <em>нет</em>}
              {t.variables.map((v) => <code key={v}>{'{{' + v + '}}'}</code>)}
            </div>

            {t.group === 'auth' && <p className="emhint">Письма авторизации отправляет Supabase — после правки нажмите «Сохранить и применить», чтобы новый текст пошёл в письмах.</p>}

            {err && <p className="emerr" role="alert">{err}</p>}
            {msg && <p className="emok" role="status">{msg}</p>}

            <div className="emfoot">
              <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
                {busy ? 'Сохраняем…' : t.group === 'auth' ? 'Сохранить и применить' : 'Сохранить'}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => void reset()}>По умолчанию</button>
              {ov && <span className="emdirty">изменён</span>}
            </div>
          </div>

          <div className="emcard prev">
            <div className="emtitle"><h2>Предпросмотр</h2><span className="empv">на примере данных</span></div>
            <iframe className="emframe" title="Предпросмотр письма" sandbox="" referrerPolicy="no-referrer" srcDoc={replaceVars(html, PREVIEW_VARS)} />
          </div>
        </section>
      </div>
    </div>
  )
}
