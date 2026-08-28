/**
 * Escapa los comodines de `ILIKE`/`LIKE` en un término escrito por el
 * usuario, para el camino PostgREST (`.ilike()`/`.or()` de supabase-js).
 *
 * Mismo bug que F5 cerró dentro de `search_leads` y `search_quote_vehicles`
 * (`20260828060000`, vía `search_pattern()` en SQL): sin esto, buscar `%`
 * devuelve el ámbito entero y `_` matchea cualquier carácter. No es
 * inyección de SQL —el término viaja como valor, no como sintaxis— sino de
 * patrón.
 *
 * Son **cuatro** caracteres y no dos: además de `%` y `_`, va el backslash
 * (el carácter de escape que usa `LIKE`) y el **asterisco**, que PostgREST
 * traduce a `%` como alias propio — verificado contra el stack local,
 * `ilike.%*%` devuelve lo mismo que `ilike.%%%`.
 *
 * Una sola pasada con clase de caracteres, a propósito: encadenar `replace`
 * por carácter obliga a poner el backslash primero, porque si no el segundo
 * `replace` vuelve a escapar los backslashes que acaba de introducir el
 * primero.
 *
 * Único punto de esta implementación en el repo — quien necesite además
 * insensibilidad a acentos compone sobre esta base con `normalizeSearch`
 * (`@/lib/utils`), no redefine el escapado.
 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_*]/g, (c) => `\\${c}`)
}

/**
 * Envuelve un valor de filtro PostgREST en comillas dobles para que sus
 * caracteres reservados (`, . : ( )` — ver "Reserved characters" en la
 * gramática de URL de PostgREST) no se interpreten como sintaxis de
 * `.or()`/`.and()` (separador de cláusula, agrupación) en vez de contenido
 * literal. Dentro de las comillas, `\` y `"` se escapan con backslash — la
 * regla que esa misma documentación especifica para valores citados.
 *
 * Escapar el patrón con `escapeLikePattern` no alcanza para un `.or()`: esa
 * función vuelve literales los comodines de `LIKE`, pero una coma en el
 * término sigue siendo, para la sintaxis de `.or()`, el separador entre
 * cláusulas — parte el predicado igual, patrón escapado o no. Son dos
 * problemas distintos (semántica de `LIKE` vs. sintaxis de `.or()`) y esta
 * función resuelve el segundo.
 *
 * Aplicar sobre el patrón ya armado (con sus `%` de wildcard incluidos),
 * después de `escapeLikePattern` — nunca antes, ni en su lugar. Innecesaria
 * para un `.ilike()`/`.eq()` de una sola columna: el valor ocupa todo su
 * propio parámetro de query ahí, sin sintaxis de combinador que lo parta.
 */
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`
}
