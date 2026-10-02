/**
 * El estado de un proyecto, **derivado** de sus repuestos (§6.8): el proyecto no
 * tiene flujo propio, así que su estado nunca puede contradecir al de sus ítems.
 *
 *  · cuántos repuestos hay en cada fase (sólo las que tienen alguno);
 *  · la fase **más atrasada** entre los repuestos que no están en una fase final
 *    (la primera del flujo en la que hay alguno: es lo que frena al proyecto);
 *  · «completo»: hay repuestos y todos están en una fase final;
 *  · «cerrado»: tiene `closed_at` (se archivó; no es lo mismo que completo).
 *
 * El orden del flujo es el de la lista de fases (`getPartStates` la devuelve por
 * `sort_order`). Puro y sin React.
 */

export interface StatusPhase {
  id: string
  name: string
  color: string
  isFinal: boolean
}

export interface PhaseCount extends StatusPhase {
  count: number
}

export interface ProjectStatus {
  total: number
  /** Las fases con al menos un repuesto, en el orden del flujo. */
  counts: PhaseCount[]
  /** Repuestos que ya están en una fase final. */
  finalCount: number
  /** Repuestos que todavía no llegaron a una fase final. */
  openCount: number
  /** La primera fase del flujo con un repuesto no final; `null` si no hay ninguno. */
  mostBehind: PhaseCount | null
  /** Hay repuestos y todos están en una fase final. */
  complete: boolean
  closed: boolean
}

export function deriveProjectStatus(input: {
  items: readonly { stateId: string }[]
  /** Las fases en el orden del flujo. */
  phases: readonly StatusPhase[]
  closedAt: string | null
}): ProjectStatus {
  const perPhase = new Map<string, number>()
  for (const item of input.items) {
    perPhase.set(item.stateId, (perPhase.get(item.stateId) ?? 0) + 1)
  }

  const counts: PhaseCount[] = input.phases
    .filter((p) => perPhase.has(p.id))
    .map((p) => ({ ...p, count: perPhase.get(p.id) ?? 0 }))

  const total = input.items.length
  const finalCount = counts
    .filter((c) => c.isFinal)
    .reduce((sum, c) => sum + c.count, 0)
  const openCount = total - finalCount
  const mostBehind = counts.find((c) => !c.isFinal) ?? null

  return {
    total,
    counts,
    finalCount,
    openCount,
    mostBehind,
    complete: total > 0 && openCount === 0,
    closed: input.closedAt != null,
  }
}
