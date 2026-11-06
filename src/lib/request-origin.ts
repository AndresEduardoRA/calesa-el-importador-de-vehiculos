/**
 * El origen del pedido: el header `Origin` (lo manda el navegador en todo POST de una server action) y, si falta, el host
 * reenviado. Un `Origin` falso no abre nada: si la URL no está en la lista de Auth, GoTrue cae a la Site URL.
 *
 * Lo comparten las invitaciones (`configuracion`) y la recuperación de contraseña (`auth`, `perfil`): infraestructura sin dominio,
 * por eso vive acá y no en una feature (CLAUDE.md, «Dirección de dependencia entre features»).
 */
export function resolveRequestOrigin(h: {
  origin?: string | null
  host?: string | null
  forwardedHost?: string | null
  forwardedProto?: string | null
}): string | null {
  if (h.origin) {
    return h.origin
  }
  const host = h.forwardedHost ?? h.host
  if (!host) {
    return null
  }
  const proto =
    h.forwardedProto ??
    (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https')
  return `${proto}://${host}`
}
