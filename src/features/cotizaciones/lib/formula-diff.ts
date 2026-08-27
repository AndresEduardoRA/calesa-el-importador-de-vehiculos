export interface ParamDiffRow {
  key: string
  before: number | undefined
  /** `undefined` sólo puede pasar comparando filas de historial con params
   * parcial/legacy (`getFormulaVersionHistory` no las descarta a propósito);
   * en un borrador/publicada válidos siempre está presente. */
  after: number | undefined
  changed: boolean
}

/**
 * Diff plano de dos `params` jsonb de `quote_formula_versions`. Sin tipos por
 * origen a propósito: así sirve para comparar un borrador en curso contra
 * cualquier versión anterior sin acoplarse a `UsaFormulaParams`/
 * `ChinaFormulaParams`. Se usa en tres lugares (el historial, el editor de
 * borrador y el modal de publicar), cada uno con su propio render — por eso
 * se comparte esta función y no un componente.
 */
export function diffFormulaParams(
  before: Record<string, number> | null | undefined,
  after: Record<string, number>,
): ParamDiffRow[] {
  const keys = new Set([
    ...(before ? Object.keys(before) : []),
    ...Object.keys(after),
  ])
  return [...keys].sort().map((key) => ({
    key,
    before: before?.[key],
    after: after[key],
    changed: before?.[key] !== after[key],
  }))
}
