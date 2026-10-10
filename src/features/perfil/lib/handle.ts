/**
 * Formato del usuario (`profiles.handle`) — sin I/O, para que lo compartan el
 * formulario de `/perfil`, el de «Perfil público del sitio» del equipo
 * (`configuracion`) y su acción de servidor.
 *
 * Espeja `handle_format` de la base (`^[a-z0-9_-]{3,50}$`). La unicidad la
 * manda `profiles_handle_key` (UNIQUE): no se puede decidir sin la base.
 */

export const HANDLE_MIN_LENGTH = 3
export const HANDLE_MAX_LENGTH = 50

/** Mientras se escribe: sólo los caracteres permitidos, sin exigir el largo. */
export const HANDLE_CHARS_RE = /^[a-z0-9_-]*$/

export const HANDLE_CHARS_MESSAGE = 'Solo minúsculas, números, _ o -'

/** `profiles_handle_key` (23505): el mismo texto que da el equipo al cargar un perfil público. */
export const HANDLE_TAKEN_MESSAGE =
  'Ese usuario (handle) ya lo usa otra persona. Probá con otro.'

/** `handle_format` (23514): sólo llega si esta validación y el CHECK de la base se separan. */
export const HANDLE_FORMAT_MESSAGE = `El usuario admite sólo minúsculas, números, _ o -, entre ${HANDLE_MIN_LENGTH} y ${HANDLE_MAX_LENGTH} caracteres`

export type HandleValidation =
  { ok: true; value: string | null } | { ok: false; error: string }

/** Valida un handle completo. Vacío = «sin usuario» (`null`). */
export function validateHandle(raw: string): HandleValidation {
  const value = raw.trim()
  if (value === '') {
    return { ok: true, value: null }
  }
  if (!HANDLE_CHARS_RE.test(value)) {
    return { ok: false, error: HANDLE_CHARS_MESSAGE }
  }
  if (value.length < HANDLE_MIN_LENGTH || value.length > HANDLE_MAX_LENGTH) {
    return {
      ok: false,
      error: `El usuario debe tener entre ${HANDLE_MIN_LENGTH} y ${HANDLE_MAX_LENGTH} caracteres`,
    }
  }
  return { ok: true, value }
}
