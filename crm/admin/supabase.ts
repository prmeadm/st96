// Лёгкий клиент админки: имитирует supabase-js, но ходит только в серверный API
// (/api/admin-db, /api/admin-storage, /api/auth). В бандле нет @supabase/supabase-js,
// supabase.co и anon-ключа.

type Res = { data: any; error: any; count?: number | null; status?: number }

class Query {
  private table: string
  private ops: [string, ...any[]][] = []
  private terminal: 'single' | 'maybeSingle' | null = null
  constructor(table: string) { this.table = table }
  private push(m: string, args: any[]) { this.ops.push([m, ...args]); return this }
  select(...a: any[]) { return this.push('select', a) }
  insert(...a: any[]) { return this.push('insert', a) }
  update(...a: any[]) { return this.push('update', a) }
  delete(...a: any[]) { return this.push('delete', a) }
  upsert(...a: any[]) { return this.push('upsert', a) }
  eq(...a: any[]) { return this.push('eq', a) }
  neq(...a: any[]) { return this.push('neq', a) }
  gt(...a: any[]) { return this.push('gt', a) }
  gte(...a: any[]) { return this.push('gte', a) }
  lt(...a: any[]) { return this.push('lt', a) }
  lte(...a: any[]) { return this.push('lte', a) }
  like(...a: any[]) { return this.push('like', a) }
  ilike(...a: any[]) { return this.push('ilike', a) }
  in(...a: any[]) { return this.push('in', a) }
  is(...a: any[]) { return this.push('is', a) }
  or(...a: any[]) { return this.push('or', a) }
  match(...a: any[]) { return this.push('match', a) }
  contains(...a: any[]) { return this.push('contains', a) }
  order(...a: any[]) { return this.push('order', a) }
  limit(...a: any[]) { return this.push('limit', a) }
  range(...a: any[]) { return this.push('range', a) }
  filter(...a: any[]) { return this.push('filter', a) }
  single() { this.terminal = 'single'; return this }
  maybeSingle() { this.terminal = 'maybeSingle'; return this }
  then(onf?: ((r: Res) => any) | null, onr?: ((e: any) => any) | null) { return this.execute().then(onf ?? undefined, onr ?? undefined) }
  private async execute(): Promise<Res> {
    try {
      const r = await fetch('/api/admin-db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table: this.table, ops: this.ops, terminal: this.terminal }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return { data: null, error: j.error ?? { message: 'request_failed' }, status: r.status }
      return j as Res
    } catch {
      return { data: null, error: { message: 'network' } }
    }
  }
}

class Rpc {
  private name: string
  private args?: any
  constructor(name: string, args?: any) { this.name = name; this.args = args }
  then(onf?: ((r: Res) => any) | null, onr?: ((e: any) => any) | null) { return this.execute().then(onf ?? undefined, onr ?? undefined) }
  private async execute(): Promise<Res> {
    try {
      const r = await fetch('/api/admin-db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rpc: { name: this.name, args: this.args ?? {} } }) })
      const j = await r.json().catch(() => ({}))
      return r.ok ? (j as Res) : { data: null, error: j.error ?? { message: 'rpc_failed' } }
    } catch {
      return { data: null, error: { message: 'network' } }
    }
  }
}

const listeners = new Set<(u: any) => void>()
async function currentUser(): Promise<any | null> {
  try { const r = await fetch('/api/auth?action=session'); const j = await r.json().catch(() => ({})); return j.user ?? null } catch { return null }
}

export const supabase = {
  from(table: string): Query { return new Query(table) },
  rpc(name: string, args?: any): Rpc { return new Rpc(name, args) },
  auth: {
    async getSession() { const u = await currentUser(); return { data: { session: u ? { user: u } : null } } },
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      try {
        const r = await fetch('/api/auth?action=signin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
        const j = await r.json().catch(() => ({}))
        if (j.error) return { error: { message: j.error.message || 'auth_failed' } }
        listeners.forEach((cb) => cb(j.user ?? null))
        return { error: null }
      } catch {
        return { error: { message: 'network' } }
      }
    },
    async signOut() {
      try { await fetch('/api/auth?action=logout', { method: 'POST' }) } catch { /* ignore */ }
      listeners.forEach((cb) => cb(null))
    },
    onAuthStateChange(cb: (e: string, s: any) => void) {
      const l = (u: any) => cb('SIGNED_IN', u ? { user: u } : null)
      listeners.add(l)
      return { data: { subscription: { unsubscribe() { listeners.delete(l) } } } }
    },
  },
  storage: {
    from(bucket: string) {
      return {
        async upload(path: string, file: Blob, opts?: { contentType?: string; cacheControl?: string }) {
          try {
            const fd = new FormData()
            fd.append('file', file)
            if (opts?.contentType) fd.append('contentType', opts.contentType)
            const r = await fetch(`/api/admin-storage?action=upload&bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}`, { method: 'POST', body: fd })
            const j = await r.json().catch(() => ({}))
            return { data: j.data ?? null, error: j.error ?? (r.ok ? null : { message: 'upload_failed' }) }
          } catch {
            return { data: null, error: { message: 'network' } }
          }
        },
        async remove(paths: string[]) {
          try {
            const r = await fetch('/api/admin-storage?action=remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bucket, paths }) })
            const j = await r.json().catch(() => ({}))
            return { data: j.data ?? null, error: j.error ?? null }
          } catch {
            return { data: null, error: { message: 'network' } }
          }
        },
        getPublicUrl(path: string) { return { data: { publicUrl: `${location.origin}/media/${bucket}/${path}` } } },
      }
    },
  },
}

/** Номер группы для ссылок на темы t.me/c/<id>/<тема> (без префикса -100) */
export const GROUP_LINK_ID = ((import.meta.env.VITE_TG_GROUP_ID as string | undefined) ?? '').replace(/^-100/, '')
