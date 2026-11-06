import { EMAIL_LINK_TTL_SECONDS } from '@/features/auth/lib/password-rules'

/**
 * Reglas puras de las invitaciones al equipo (alta sólo por invitación, docs/DECISIONES.md, 2026-11-06).
 *
 * Quién puede invitar con qué rol NO se decide acá: lo decide la base (`team_invitation_create` aplica la dominancia de
 * `rbac_grant_role`). Lo de acá es lo que la interfaz ofrece, para que no ofrezca lo que el servidor va a rechazar, y los
 * textos de los errores del correo.
 */

/** Cuántas invitaciones pendientes se listan por página (la lista puede crecer: `.claude/rules/escala.md`). */
export const INVITATIONS_PAGE_SIZE = 20

/** Espeja `team_invitations_email_format`. */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function normalizeInviteEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function isValidInviteEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeInviteEmail(email))
}

interface RoleLike {
  id: string
  name: string
  isSystem: boolean
  /** `permisos(rol) ⊆ permisos(yo)`, calculado en SQL (`my_role_context`). */
  isDominated: boolean
  sortOrder: number
}

export interface InvitableRoleOption {
  id: string
  name: string
  disabled: boolean
  /** Por qué no se puede elegir (sólo si `disabled`). */
  reason: string | null
}

export const NOT_DOMINATED_REASON =
  'Incluye permisos que tú no tienes, así que no puedes invitar con este rol.'

/**
 * Los roles que ofrece el modal: sólo los BASE (de sistema; los adicionales se agregan después de que la persona acepte), del
 * más alto al más bajo. Los que el invitador no domina van deshabilitados con el motivo: el servidor los rechaza igual.
 */
export function invitableRoleOptions(roles: RoleLike[]): InvitableRoleOption[] {
  return roles
    .filter((r) => r.isSystem)
    .sort((a, b) => b.sortOrder - a.sortOrder)
    .map((r) => ({
      id: r.id,
      name: r.name,
      disabled: !r.isDominated,
      reason: r.isDominated ? null : NOT_DOMINATED_REASON,
    }))
}

/** `expired` cuando el último correo salió hace más del vencimiento de los enlaces de Auth. */
export type InvitationLinkState = 'active' | 'expired'

export function invitationLinkState(
  lastSentAt: string,
  now: number = Date.now(),
): InvitationLinkState {
  const sent = new Date(lastSentAt).getTime()
  if (Number.isNaN(sent)) {
    return 'expired'
  }
  return now - sent >= EMAIL_LINK_TTL_SECONDS * 1000 ? 'expired' : 'active'
}

/** A dónde manda el correo: la página que fija la contraseña. Tiene que estar en `additional_redirect_urls`. */
export const INVITATION_PATH = '/auth/invitacion'

export function inviteRedirectUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}${INVITATION_PATH}`
}

/**
 * El origen del pedido: el header `Origin` (lo manda el navegador en todo POST de una server action) y, si falta, el host
 * reenviado. Un `Origin` falso no abre nada: si la URL no está en la lista de Auth, GoTrue cae a la Site URL.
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

/** Texto en español para un error de GoTrue al mandar el correo (`error.code`). */
export function inviteErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Se alcanzó el límite de correos por hora. Intenta de nuevo más tarde.'
    case 'email_exists':
    case 'user_already_exists':
      return 'Esa persona ya tiene una cuenta.'
    case 'email_address_invalid':
      return 'El correo no es válido.'
    case 'email_address_not_authorized':
      return 'El servicio de correo no está autorizado a escribirle a esa dirección.'
    default:
      return 'No se pudo enviar el correo de invitación. La invitación no quedó creada: intenta de nuevo.'
  }
}

export const RESEND_FAILED_MESSAGE =
  'No se pudo reenviar el correo. La invitación sigue pendiente.'
export const ALREADY_ACCEPTED_MESSAGE =
  'La persona ya aceptó la invitación. La lista se actualizó.'
export const REVOKE_USER_NOT_DELETED_WARNING =
  'La invitación se retiró, pero no se pudo borrar el acceso pendiente. El enlace igual ya no sirve.'
export const MARK_SENT_FAILED_WARNING =
  'El correo salió, pero no se pudo registrar el reenvío en la lista.'
