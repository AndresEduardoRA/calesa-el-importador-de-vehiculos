/**
 * Codificación de filtros en la URL, compartida por servidor y cliente.
 *
 * Un filtro multi-valor viaja como CSV (`?venta=SOLD,LIVE`) para que un valor
 * único siga siendo un param legible y compatible con los enlaces antiguos
 * (`?estado=<uuid>` sigue funcionando: parsea como lista de un elemento).
 *
 * Sin I/O ni React: lo usan tanto las `queries/` como los componentes de UI.
 */

/** Todos los searchParams de una página, ya resueltos. */
export type FilterSearchParams = Record<string, string | undefined>

/** CSV → lista de valores no vacíos y sin duplicados. */
export function parseList(value: string | null | undefined): string[] {
  if (!value) {
    return []
  }
  const seen = new Set<string>()
  for (const raw of value.split(',')) {
    const v = raw.trim()
    if (v) {
      seen.add(v)
    }
  }
  return [...seen]
}

/** Lista → CSV, o `null` si queda vacía (el param se borra de la URL). */
export function serializeList(values: string[]): string | null {
  const clean = values.filter(Boolean)
  return clean.length > 0 ? clean.join(',') : null
}

/** Añade o quita `value` de la lista (para checkboxes multi-valor). */
export function toggleListValue(values: string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value]
}

/** Número finito o `null` (cadena vacía, basura y `NaN` caen a `null`). */
export function parseNumberParam(
  value: string | null | undefined,
): number | null {
  if (value == null || value.trim() === '') {
    return null
  }
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** `'true'` / `'false'` → booleano; cualquier otra cosa → `null` (sin filtro). */
export function parseBoolParam(
  value: string | null | undefined,
): boolean | null {
  if (value === 'true') {
    return true
  }
  if (value === 'false') {
    return false
  }
  return null
}

/**
 * `YYYY-MM-DD` → ISO del **inicio** de ese día en hora local.
 * Devuelve `null` si el valor no es una fecha válida.
 */
export function parseDateFrom(value: string | null | undefined): string | null {
  const d = parseDateOnly(value)
  if (!d) {
    return null
  }
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

/** `YYYY-MM-DD` → ISO del **fin** de ese día en hora local (rango inclusivo). */
export function parseDateTo(value: string | null | undefined): string | null {
  const d = parseDateOnly(value)
  if (!d) {
    return null
  }
  d.setHours(23, 59, 59, 999)
  return d.toISOString()
}

function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const parts = value.split('-').map(Number)
  const [y, m, d] = parts as [number, number, number]
  const date = new Date(y, m - 1, d)
  return Number.isNaN(date.getTime()) ? null : date
}

/** `YYYY-MM-DD` → `Date` local a medianoche (para los date pickers). */
export function dateParamToDate(value: string | null | undefined): Date | null {
  const d = parseDateOnly(value)
  if (!d) {
    return null
  }
  d.setHours(0, 0, 0, 0)
  return d
}

/** `Date` → `YYYY-MM-DD` en hora **local** (nunca UTC: correría el día). */
export function dateToParam(date: Date | null): string | null {
  if (!date || Number.isNaN(date.getTime())) {
    return null
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Formatea `YYYY-MM-DD` como `DD/MM/AAAA` para los chips activos. */
export function formatDateParam(value: string): string {
  const parts = value.split('-')
  if (parts.length !== 3) {
    return value
  }
  const [y, m, d] = parts
  return `${d}/${m}/${y}`
}
