/**
 * Generación de ids cortos (columna, grupo, fila, token de color) para el
 * editor visual — nunca los escribe el admin a mano, se derivan de la
 * etiqueta que sí escribe, para que `ColumnId`/`ColorToken`/etc. no terminen
 * con espacios o mayúsculas.
 */
export function slugify(label: string): string {
  const base = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'campo'
}

/** `slugify(label)`, con un sufijo numérico si ya existe en `taken`. */
export function uniqueSlug(label: string, taken: ReadonlySet<string>): string {
  const base = slugify(label)
  if (!taken.has(base)) {
    return base
  }
  let i = 2
  while (taken.has(`${base}-${i}`)) {
    i++
  }
  return `${base}-${i}`
}
