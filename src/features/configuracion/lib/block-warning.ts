/**
 * Lo que se le dice al dueño cuando la base informa que bloqueó pero NO cerró las sesiones. No hay un camino admin para cerrarlas
 * desde acá: GoTrue no tiene un endpoint que cierre las sesiones de un usuario por id sin banearlo (`auth.admin.signOut(jwt)` pide
 * el JWT del propio usuario; `docs/DECISIONES.md`, 2026-11-05). El usuario ya no lee ni escribe nada por la API: los candados RLS
 * lo cierran con cualquier JWT.
 */
export const SESSIONS_NOT_CLOSED_WARNING =
  'La persona quedó bloqueada y ya no puede leer ni escribir datos, pero no se pudieron cerrar sus sesiones abiertas: la base no tiene permiso sobre las sesiones de Auth. Sus sesiones siguen abiertas y pueden renovarse (sin datos: la API les devuelve vacío). Para cerrarlas, avisá al responsable técnico: hay que darle ese permiso a la base y volver a bloquear, o cerrarlas desde el panel de Auth.'
