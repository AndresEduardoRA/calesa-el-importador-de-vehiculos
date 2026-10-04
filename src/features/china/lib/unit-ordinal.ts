/**
 * «Unidad 2 de 3»: el rótulo de una unidad entre las de su venta (docs/flujos-por-origen.md
 * §2.2). **Un cálculo y no una columna**: el orden de alta es `created_at, id`, y existe para que
 * dos unidades iguales —mismo modelo, cliente y fase— no se vean como filas idénticas. Si una se
 * borra, las siguientes suben un lugar (una unidad borrada le devuelve su lugar a la venta).
 *
 * Puro: sin I/O ni React.
 */

import type { UnitOrdinal } from '../types'

export interface OrdinalSource {
  id: string
  quoteId: string | null
  createdAt: string
}

/** Cuántas unidades cubre una venta: lo anotado, o 1 si nadie anotó nada (`china_quote_units`). */
export function declaredUnits(count: number | null | undefined): number {
  return count != null && count >= 1 ? count : 1
}

/**
 * El lugar de cada unidad en su venta. `siblings` son TODAS las unidades de las ventas que
 * interesan (no sólo las de la página que se dibuja) y `declared` cuántas cubre cada venta.
 * Una unidad sin cotización no tiene lugar (`null`).
 *
 * `total` es lo que cubre la venta, no cuántas hay: «Unidad 2 de 3» con dos creadas y una por
 * crear dice 3, que es lo que la venta cubre. Si hay más creadas que lo anotado (se bajó N a
 * mano por la base), `total` nunca queda por debajo del lugar.
 */
export function unitOrdinals(
  siblings: readonly OrdinalSource[],
  declared: ReadonlyMap<string, number>,
): Map<string, UnitOrdinal> {
  const byQuote = new Map<string, OrdinalSource[]>()
  for (const s of siblings) {
    if (s.quoteId == null) {
      continue
    }
    const list = byQuote.get(s.quoteId) ?? []
    list.push(s)
    byQuote.set(s.quoteId, list)
  }

  const out = new Map<string, UnitOrdinal>()
  for (const [quoteId, units] of byQuote) {
    // Comparación de cadenas a secas, no `localeCompare`: es el orden de `(created_at, id)` de la
    // base (las unidades de una misma llamada comparten `created_at`, así que desempata el id).
    const sorted = [...units].sort((a, b) =>
      a.createdAt !== b.createdAt
        ? a.createdAt < b.createdAt
          ? -1
          : 1
        : a.id < b.id
          ? -1
          : 1,
    )
    const total = Math.max(declaredUnits(declared.get(quoteId)), sorted.length)
    sorted.forEach((u, i) => {
      out.set(u.id, { position: i + 1, total })
    })
  }
  return out
}

/** «Unidad 2 de 3», o «Unidad» a secas cuando la venta cubre una sola. */
export function describeOrdinal(ordinal: UnitOrdinal | null): string {
  if (ordinal == null || ordinal.total <= 1) {
    return 'Unidad'
  }
  return `Unidad ${ordinal.position} de ${ordinal.total}`
}
