import type { DepreciationScope } from '@/features/configuracion/types'

/** Una pill de la tabla de depreciación: el año y el factor que aplica. */
export interface DepreciationEntry {
  year: number
  factor: number
}

/**
 * Las tres tablas de depreciación ya agrupadas por variante, tal como las
 * consume el cotizador. Las produce `getDepreciationFactors()`.
 *
 * Los factores viven en `quote_depreciation_factors` desde la migración
 * `20260817120000`; este módulo ya no los conoce. Lo único que queda acá son
 * los tipos y el helper de abajo, todo puro y sin I/O.
 */
export type DepreciationTables = Record<DepreciationScope, DepreciationEntry[]>

/**
 * Traslada un factor de una tabla a otra **por año**: se busca a qué año
 * corresponde el factor actual en `src` y se devuelve el factor de ese mismo
 * año en `dst`. Lo usa el cotizador USA al cambiar entre Moto y no-Moto, que
 * son dos tablas distintas para el mismo año.
 *
 * Devuelve `null` cuando no hay match —el factor actual no figura en `src`, o
 * ese año no existe en `dst`— y es responsabilidad del llamador decidir qué
 * hacer. En la práctica conserva el valor que tenía el usuario.
 *
 * 🔴 Deliberadamente **sin fallback posicional**. La versión anterior de este
 * bloque (inline en `usa/components/quote/index.tsx`) terminaba en
 * `?? dstTable[0]!.factor`, o sea el año 2026: un factor que no figurara en la
 * tabla —prefill de una cotización vieja, valor tecleado a mano en el `XCell`,
 * o un factor dado de baja— se pisaba en silencio al cambiar de tipo de
 * vehículo. Un valor que el usuario escribió no se reemplaza por adivinanza.
 */
export function mapFactorAcrossTables(
  src: DepreciationEntry[],
  dst: DepreciationEntry[],
  factor: number,
): number | null {
  const year = src.find((e) => e.factor === factor)?.year
  const mapped =
    year != null ? dst.find((e) => e.year === year)?.factor : undefined
  return mapped ?? null
}

/**
 * Qué tabla ofrecer en el cotizador para `scope`, cayendo a `fallback` cuando
 * esa tabla está vacía —p. ej. `china_moto` recién creada y sin filas activas
 * todavía—. Nunca a `NaN` ni a un factor `0`: sin esto, el primer día de
 * `china_moto` (vacía hasta que el admin la cargue) dejaría al cotizador sin
 * ninguna pill para ofrecer.
 *
 * Es la elección de QUÉ lista de pills mostrar, no de qué pestaña abrir en el
 * editor: `DepreciationModal` sigue abriendo en el scope real aunque esté
 * vacío, porque ahí es donde el admin va a cargarlo.
 */
export function resolveDepreciationTable(
  tables: DepreciationTables,
  scope: DepreciationScope,
  fallback: DepreciationScope,
): DepreciationEntry[] {
  const table = tables[scope]
  return table.length > 0 ? table : tables[fallback]
}
