/**
 * `{ ...obj, [key]: value }` con `value` posiblemente `undefined` no
 * compila para una clave opcional bajo `exactOptionalPropertyTypes: true`
 * (.claude/rules/ui.md: "`{ x?: T }` no acepta `x: undefined` explícito"). Este
 * helper hace lo mismo pero BORRANDO la clave en vez de asignarle
 * `undefined` — el caso que dispara este archivo es `Cell.override`/
 * `ItemCell.override`, que se "limpia" seguido en el editor de plantillas.
 */
export function setOptional<T extends object, K extends keyof T>(
  obj: T,
  key: K,
  value: T[K] | undefined,
): T {
  if (value === undefined) {
    const rest = { ...obj }
    delete rest[key]
    return rest
  }
  return { ...obj, [key]: value }
}
