// Автопровижининг агента: после оплаты пакета клиент получает рабочий экземпляр без участия админа.
// RPC crm.sale_agent_provision идемпотентна: один агент на проект, создаётся только при наличии
// периода пакета packages.kind='agent'.

type Db = any

/** Вернуть/создать агента для проекта. null — если пакет агента не оплачен. */
export async function ensureAgentForProject(db: Db, projectId: string | null): Promise<string | null> {
  if (!projectId) return null
  try {
    const { data, error } = await db.rpc('sale_agent_provision', { p_project_id: projectId })
    if (error) return null
    return typeof data === 'string' ? data : null
  } catch {
    return null
  }
}

/** Пройтись по всем проектам клиента (ленивый провижининг при открытии кабинета). */
export async function ensureAgentsForClient(db: Db, clientId: string): Promise<void> {
  const { data } = await db.from('client_projects').select('id').eq('client_id', clientId).limit(50)
  for (const p of (data ?? []) as { id: string }[]) {
    await ensureAgentForProject(db, p.id)
  }
}

/**
 * После подтверждения оплаты: провижиним модуль по каждой позиции заказа.
 * Проекты берём из order_items.project_id (per-line), плюс orders.project_id для совместимости.
 * Ошибки не пробрасываем: оплата уже подтверждена, агент создастся лениво при открытии кабинета.
 */
export async function ensureModuleForOrder(db: Db, orderId: string | null): Promise<void> {
  if (!orderId) return
  try {
    const [{ data: items }, { data: order }] = await Promise.all([
      db.from('order_items').select('project_id').eq('order_id', orderId),
      db.from('orders').select('id, project_id, client_id').eq('id', orderId).maybeSingle(),
    ])
    const projectIds = new Set<string>()
    for (const it of (items ?? []) as { project_id: string | null }[]) {
      if (it.project_id) projectIds.add(it.project_id)
    }
    if (order?.project_id) projectIds.add(order.project_id)
    if (projectIds.size === 0) {
      if (order?.client_id) await ensureAgentsForClient(db, order.client_id)
      return
    }
    for (const pid of projectIds) {
      await ensureAgentForProject(db, pid)
    }
  } catch {
    /* провижининг не должен ломать подтверждение оплаты */
  }
}

/** Устаревшее имя (обратная совместимость для админки/колбэка). */
export const ensureAgentForOrder = ensureModuleForOrder
