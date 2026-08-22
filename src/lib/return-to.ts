/**
 * Contexto de retorno en la URL: de dónde salió el usuario, para volver ahí
 * cuando termine de guardar.
 *
 * El cotizador se abre desde media docena de sitios (la ficha de un lead, el
 * drawer del listado, el detalle de un vehículo, el sidebar…) y hasta ahora
 * aterrizaba siempre en `/cotizaciones`. En vez de hardcodear un destino por
 * flujo, el punto de entrada anota su propia URL en `?returnTo=` y quien
 * guarda la respeta.
 *
 * Por qué la URL y no el historial: los wizards hacen `router.replace()` para
 * reflejar origen y preventa/final, así que `router.back()` no vuelve a la
 * pantalla anterior sino a un estado intermedio del propio wizard. La URL
 * además sobrevive a una recarga y a una llegada por enlace directo.
 *
 * Sin `'use client'` ni `server-only`: lo comparten las páginas (Server
 * Components que arman `href`) y los hooks de guardado (cliente).
 */

/** Nombre del query param. Único, para que no haya dos convenciones vivas. */
export const RETURN_TO_PARAM = 'returnTo'

/**
 * Acepta solo rutas internas de esta app. El valor entra por la URL, así que
 * lo escribe cualquiera: sin este filtro, `?returnTo=https://…` convertiría
 * cada pantalla de guardado en un redirect abierto.
 *
 * Se rechaza todo lo que no empiece por `/`, y también `//host` y `/\host`,
 * que el navegador resuelve como protocol-relative hacia otro dominio.
 */
export function sanitizeReturnTo(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null
  }
  if (!value.startsWith('/')) {
    return null
  }
  // `//evil.com` y `/\evil.com` salen del sitio pese a empezar con `/`.
  if (value.startsWith('//') || value.startsWith('/\\')) {
    return null
  }
  return value
}

/**
 * Añade `returnTo` a un href ya construido, respetando el `?` que traiga.
 * Con `returnTo` vacío devuelve el href intacto — así los puntos de entrada
 * que no tienen contexto que preservar (sidebar, topbar) no cambian.
 */
export function withReturnTo(
  href: string,
  returnTo: string | null | undefined,
): string {
  const safe = sanitizeReturnTo(returnTo)
  if (!safe) {
    return href
  }
  const separator = href.includes('?') ? '&' : '?'
  return `${href}${separator}${RETURN_TO_PARAM}=${encodeURIComponent(safe)}`
}
