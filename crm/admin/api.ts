/** Вызов защищённого API сайта от имени вошедшего админа (cookie-сессия st96_sid). */
export async function callApi<T = Record<string, unknown>>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (!r) return { ok: false, error: 'нет связи с сервером' }
  const data = (await r.json().catch(() => ({}))) as T & { error?: string }
  return r.ok ? { ok: true, data } : { ok: false, error: data.error ?? `ошибка ${r.status}` }
}
