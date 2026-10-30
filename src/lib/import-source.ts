import type { ImportSource } from '@/types/database'

/**
 * Vocabulario visible de `import_source`/`ImportSource` ('usa'|'china'|
 * 'office'|'dealer'). Vive en `lib/` (no en `features/cotizaciones/`) porque lo
 * consume `components/ui/origin-tag.tsx`, compartido entre `vehiculos`,
 * `catalogo` y `cotizaciones` — y `components/ui/` no puede depender de una
 * feature. `cotizaciones/constants.ts` re-exporta ambos para no romper sus
 * consumidores existentes.
 */

/** Los cuatro orígenes, en el orden del selector del cotizador. Para iterar o
 * validar un valor que llega de la URL; `ImportSource` sigue siendo la fuente. */
export const IMPORT_SOURCES = [
  'usa',
  'china',
  'office',
  'dealer',
] as const satisfies readonly ImportSource[]

export function isImportSource(value: unknown): value is ImportSource {
  return (IMPORT_SOURCES as readonly unknown[]).includes(value)
}

// Los dos mapas se exportan como `Record<string, string>` porque se indexan con
// el `import_source` crudo de una fila (texto); la exhaustividad la garantizan
// estas constantes privadas: un origen nuevo sin rótulo o sin badge no compila.
const LABELS = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
  dealer: 'Compra directa USA',
} as const satisfies Record<ImportSource, string>

/**
 * Clases del badge de origen. `badge-copper`/`badge-pine` de `globals.css`:
 * hasta F0 no estaban definidas y este objeto reescribía el patrón a mano para
 * que "USA" y "China" no se vieran idénticos. Ya existen, y encima resuelven el
 * modo oscuro (los tokens `-ink`), cosa que la copia a mano no hacía.
 *
 * Compra directa USA va SIN color (`badge` a secas): no es subasta, así que no
 * lleva el cobre de USA, y tampoco el gris relleno de Oficina. El rótulo dice
 * «USA» igual.
 */
const BADGES = {
  usa: 'badge badge-copper',
  china: 'badge badge-pine',
  office:
    'badge border-(--color-line-strong) bg-(--color-surface-3) text-(--color-ink-soft)',
  dealer: 'badge',
} as const satisfies Record<ImportSource, string>

export const IMPORT_SOURCE_LABEL: Record<string, string> = LABELS

export const IMPORT_SOURCE_BADGE: Record<string, string> = BADGES
