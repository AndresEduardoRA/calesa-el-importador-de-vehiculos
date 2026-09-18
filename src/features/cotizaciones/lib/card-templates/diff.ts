/**
 * Diff estructural genérico de dos `QuoteCardDefinition` (o cualquier JSON),
 * por PATH — no por campo a mano como `formula-diff.ts` (ahí alcanza porque
 * `params` es plano; acá `definition` es un documento entero). Cada entrada
 * es una hoja del árbol que cambió, con el mismo estilo de path que ya usa
 * `card-template-validate.ts` (`groups[1].rows[2].cells.label.content.text`),
 * así que un admin que ya vio un error de validación reconoce el formato.
 *
 * Sirve para las notas de borrador/versión vieja (¿hay algo sin publicar?) y
 * para "cuántos cambios se pierden" al descartar un borrador — no para
 * mostrar cada cambio en detalle en el modal de publicar, donde lo que
 * importa es la tarjeta renderizada (§11).
 */

const MAX_ENTRIES = 500

export interface DefinitionDiffEntry {
  path: string
  before: unknown
  after: unknown
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function diffInto(
  path: string,
  before: unknown,
  after: unknown,
  out: DefinitionDiffEntry[],
): void {
  if (out.length >= MAX_ENTRIES) {
    return
  }
  if (before === after) {
    return
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const len = Math.max(before.length, after.length)
    for (let i = 0; i < len; i++) {
      diffInto(`${path}[${i}]`, before[i], after[i], out)
    }
    return
  }
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    for (const key of keys) {
      diffInto(path ? `${path}.${key}` : key, before[key], after[key], out)
    }
    return
  }
  out.push({ path, before, after })
}

export function diffCardDefinition(
  before: unknown,
  after: unknown,
): DefinitionDiffEntry[] {
  const out: DefinitionDiffEntry[] = []
  diffInto('', before, after, out)
  return out
}
