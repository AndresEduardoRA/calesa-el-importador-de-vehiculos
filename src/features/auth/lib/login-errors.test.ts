import { describe, expect, it } from 'vitest'

import {
  AUTH_FAILED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  NO_INVITADO_MESSAGE,
  RATE_LIMITED_MESSAGE,
  callbackFailureParam,
  loginErrorMessage,
  signInErrorMessage,
} from './login-errors'

describe('loginErrorMessage', () => {
  it('traduce los dos valores de ?error=', () => {
    expect(loginErrorMessage('no-invitado')).toBe(NO_INVITADO_MESSAGE)
    expect(loginErrorMessage('auth')).toBe(AUTH_FAILED_MESSAGE)
  })

  it('ignora cualquier otro valor (no pinta texto que escribió quien armó el enlace)', () => {
    expect(loginErrorMessage(null)).toBeNull()
    expect(loginErrorMessage('')).toBeNull()
    expect(loginErrorMessage('<script>')).toBeNull()
  })

  it('el mensaje de «no invitado» manda a pedir la invitación al administrador', () => {
    expect(NO_INVITADO_MESSAGE).toMatch(/sólo por invitación/)
    expect(NO_INVITADO_MESSAGE).toMatch(/administrador/)
  })
})

describe('callbackFailureParam', () => {
  it('Google con un correo no invitado: signup_disabled', () => {
    expect(
      callbackFailureParam({
        error: 'access_denied',
        error_code: 'signup_disabled',
        error_description: 'Signups not allowed for this instance',
      }),
    ).toBe('no-invitado')
  })

  it('la segunda pared de auth.users (alta rechazada por el trigger)', () => {
    expect(
      callbackFailureParam({
        error_description: 'Database error saving new user',
      }),
    ).toBe('no-invitado')
    expect(
      callbackFailureParam({ error_description: 'alta_solo_por_invitacion' }),
    ).toBe('no-invitado')
  })

  it('cualquier otro fallo es un fallo genérico', () => {
    expect(
      callbackFailureParam({
        error: 'server_error',
        error_code: 'unexpected_failure',
      }),
    ).toBe('auth')
    expect(callbackFailureParam({})).toBe('auth')
  })
})

describe('signInErrorMessage', () => {
  it('no distingue «correo inexistente» de «contraseña mala»', () => {
    expect(signInErrorMessage('invalid_credentials')).toBe(
      INVALID_CREDENTIALS_MESSAGE,
    )
    expect(signInErrorMessage('user_not_found')).toBe(
      INVALID_CREDENTIALS_MESSAGE,
    )
  })

  it('sugiere «¿Olvidaste tu contraseña?» y conserva la frase de siempre como prefijo', () => {
    expect(INVALID_CREDENTIALS_MESSAGE).toMatch(
      /^Correo o contraseña incorrectos\./,
    )
    expect(INVALID_CREDENTIALS_MESSAGE).toMatch(/¿Olvidaste tu contraseña\?/)
    expect(INVALID_CREDENTIALS_MESSAGE).toMatch(/Google/)
  })

  it('el mismo texto para los tres códigos que no distinguen la cuenta (sin oráculo)', () => {
    const texts = new Set(
      ['invalid_credentials', 'user_not_found', 'email_not_confirmed'].map(
        signInErrorMessage,
      ),
    )
    expect(texts.size).toBe(1)
  })

  it('el límite de intentos y lo desconocido tienen su texto, en español', () => {
    expect(signInErrorMessage('over_request_rate_limit')).toBe(
      RATE_LIMITED_MESSAGE,
    )
    expect(signInErrorMessage(undefined)).toBe(AUTH_FAILED_MESSAGE)
  })
})
