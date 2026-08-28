/**
 * Normalización del término del buscador global. Puro, sin I/O: es la única
 * pieza de la feature que corre igual en el servidor y en el browser.
 */

/**
 * Piso de caracteres. **No es preferencia de UX**: los índices son GIN
 * `gin_trgm_ops` y el patrón es `LIKE '%q%'`, y un trigrama necesita 3
 * caracteres — con 1 o 2 Postgres no puede usar el índice y cae a seq scan
 * sobre `leads` y `vehicles` enteras, por cada pulsación.
 *
 * La misma decisión cubre la enumeración: barrer «a», «b», «c» devuelve casi
 * todo, así que un término de 1–2 caracteres *es* la herramienta de barrido
 * (docs/buscador-global.md §8.2).
 *
 * El piso vive **también en SQL**, en las cuatro funciones. Acá evita el viaje;
 * allá evita que llamar al RPC directo por PostgREST sea un barrido barato.
 */
export const SEARCH_MIN_CHARS = 3

/**
 * Techo. Un término de 10 KB es una forma barata de hacer trabajar al
 * planificador, y ningún nombre ni VIN real pasa de acá.
 */
export const SEARCH_MAX_CHARS = 100

/** Resultados por sección. El panel no pagina: eso vive en cada listado. */
export const SEARCH_SECTION_SIZE = 5

/**
 * Devuelve el término listo para el RPC, o `null` si no hay que consultar nada.
 *
 * No escapa comodines: eso lo hace `search_pattern()` en SQL, del lado donde el
 * término ya es un parámetro ligado. Duplicar el escapado acá sería la segunda
 * implementación que esa función existe para evitar — y encima estaría mal,
 * porque los caracteres a escapar no son los mismos en los dos caminos (tres
 * por RPC, cuatro por la sintaxis de filtros de PostgREST, que traduce `*` a
 * `%` como alias propio; para ese otro camino existe `escapeLikePattern` en
 * `features/leads/actions.ts`).
 *
 * El recorte va por **puntos de código** y no por unidades UTF-16: un
 * `slice(0, 100)` puede partir un par suplente al medio y dejar un surrogate
 * suelto, que no es UTF-8 válido y rompe el JSON del request antes de llegar a
 * la base.
 */
export function normalizeSearchTerm(raw: string): string | null {
  const points = Array.from(raw.trim())
  if (points.length < SEARCH_MIN_CHARS) {
    return null
  }
  const capped = points.slice(0, SEARCH_MAX_CHARS).join('').trim()
  // Se vuelve a medir tras el recorte, y no es defensivo de más: `'ab' + 200
  // espacios + 'c'` pasa el piso con 203 puntos y queda en `'ab'` después de
  // cortar en 100 y volver a trimear. Sin esta segunda medición, ese término
  // llegaría al RPC con 2 caracteres.
  const kept = Array.from(capped)
  return kept.length >= SEARCH_MIN_CHARS ? capped : null
}
