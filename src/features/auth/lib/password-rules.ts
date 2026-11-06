/**
 * Reglas de la contraseña al fijarla desde una invitación (alta sólo por invitación, docs/DECISIONES.md, 2026-11-06).
 *
 * Espejan `supabase/config.toml` (`minimum_password_length` y `password_requirements = "letters_digits"`): GoTrue las exige
 * de todos modos, pero validarlas ANTES de verificar el enlace evita gastarlo con una contraseña que igual se iba a rechazar.
 * `auth-config.test.ts` lee `config.toml` y falla si dejan de coincidir.
 */
export const MIN_PASSWORD_LENGTH = 8
export const PASSWORD_REQUIREMENTS = 'letters_digits'

/** Vencimiento de todo enlace de correo de Auth (`[auth.email] otp_expiry`), en segundos. */
export const EMAIL_LINK_TTL_SECONDS = 3600

export type PasswordProblem = 'too_short' | 'needs_letter' | 'needs_digit'

export function passwordProblems(password: string): PasswordProblem[] {
  const problems: PasswordProblem[] = []
  if (password.length < MIN_PASSWORD_LENGTH) {
    problems.push('too_short')
  }
  if (!/\p{L}/u.test(password)) {
    problems.push('needs_letter')
  }
  if (!/[0-9]/.test(password)) {
    problems.push('needs_digit')
  }
  return problems
}

export const WEAK_PASSWORD_MESSAGE = `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres, con letras y números.`
export const PASSWORD_MISMATCH_MESSAGE = 'Las contraseñas no coinciden.'

/** Mensaje en español para mostrar, o `null` si la contraseña y su repetición son válidas. */
export function validateNewPassword(
  password: string,
  confirmation: string,
): string | null {
  if (passwordProblems(password).length > 0) {
    return WEAK_PASSWORD_MESSAGE
  }
  if (password !== confirmation) {
    return PASSWORD_MISMATCH_MESSAGE
  }
  return null
}
