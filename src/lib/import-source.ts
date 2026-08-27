/**
 * Vocabulario visible de `import_source`/`ImportSource` ('usa'|'china'|
 * 'office'). Vive en `lib/` (no en `features/cotizaciones/`) porque lo
 * consume `components/ui/origin-tag.tsx`, compartido entre `vehiculos`,
 * `catalogo` y `cotizaciones` — y `components/ui/` no puede depender de una
 * feature. `cotizaciones/constants.ts` re-exporta ambos para no romper sus
 * consumidores existentes.
 */
export const IMPORT_SOURCE_LABEL: Record<string, string> = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
}

/**
 * Clases del badge de origen. `badge-copper`/`badge-pine` de `globals.css`:
 * hasta F0 no estaban definidas y este objeto reescribía el patrón a mano para
 * que "USA" y "China" no se vieran idénticos. Ya existen, y encima resuelven el
 * modo oscuro (los tokens `-ink`), cosa que la copia a mano no hacía.
 */
export const IMPORT_SOURCE_BADGE: Record<string, string> = {
  usa: 'badge badge-copper',
  china: 'badge badge-pine',
  office:
    'badge border-(--color-line-strong) bg-(--color-surface-3) text-(--color-ink-soft)',
}
