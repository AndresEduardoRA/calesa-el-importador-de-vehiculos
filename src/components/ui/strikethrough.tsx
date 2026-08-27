/**
 * Clases de card/título para el tachado privado de leads (ver `useVisitedSnapshot`
 * para el mecanismo equivalente de "visto"). Presentacional puro, sin hooks:
 * quien lo usa ya trae `is_struck_by_me` bajado por props.
 *
 * Combinan con `visitedCardClass`/`visitedTitleClass` (`./visited`) con una
 * cadena de ternarios en vez de `cn()`: el `cn()` de este repo no hace
 * tailwind-merge, así que dos utilidades del mismo prop (`bg-*`/`border-*`,
 * `text-*`) resolverían por orden en el CSS generado, no por la que gane en
 * el DOM — mismo motivo que documenta `visitedCardClass`.
 */

/** Fondo/borde del contenedor, combinado con el estado de "visto". */
export function struckCardClass(struck: boolean, visited: boolean): string {
  if (struck && visited) {
    return 'border-(--color-visited)/35 bg-(--color-visited-soft) opacity-60'
  }
  if (struck) {
    return 'opacity-60'
  }
  if (visited) {
    return 'border-(--color-visited)/35 bg-(--color-visited-soft)'
  }
  return ''
}

/**
 * Color/decoración del título, combinado con el estado de "visto". `struck`
 * manda el color (`text-ink-faint` en vez de `text-visited`) para no repetir
 * el choque de dos `text-*` en la misma cadena de clases; `line-through`
 * siempre se agrega porque es una decoración, no un color.
 */
export function struckTitleClass(struck: boolean, visited: boolean): string {
  if (struck) {
    return 'line-through text-(--color-ink-faint)'
  }
  return visited ? 'text-(--color-visited)' : ''
}
