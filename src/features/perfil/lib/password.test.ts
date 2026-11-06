import { describe, expect, it } from 'vitest'

import { RATE_LIMITED_MESSAGE } from '@/features/auth/lib/login-errors'
import {
  CURRENT_PASSWORD_CHECK_FAILED_MESSAGE,
  CURRENT_PASSWORD_WRONG_MESSAGE,
  currentPasswordErrorMessage,
  linkSentMessage,
  sendLinkErrorMessage,
} from './password'

describe('currentPasswordErrorMessage', () => {
  it('una contraseña mala (o una cuenta sin contraseña) dice lo mismo y señala el enlace por correo', () => {
    expect(currentPasswordErrorMessage('invalid_credentials')).toBe(
      CURRENT_PASSWORD_WRONG_MESSAGE,
    )
    expect(currentPasswordErrorMessage('user_not_found')).toBe(
      CURRENT_PASSWORD_WRONG_MESSAGE,
    )
    expect(CURRENT_PASSWORD_WRONG_MESSAGE).toMatch(/enlace por correo/)
  })

  it('el límite de intentos y lo desconocido tienen su texto', () => {
    expect(currentPasswordErrorMessage('over_request_rate_limit')).toBe(
      RATE_LIMITED_MESSAGE,
    )
    expect(currentPasswordErrorMessage(undefined)).toBe(
      CURRENT_PASSWORD_CHECK_FAILED_MESSAGE,
    )
  })
})

describe('sendLinkErrorMessage', () => {
  it('dice el límite de correos con una espera entendible', () => {
    expect(sendLinkErrorMessage('over_email_send_rate_limit')).toMatch(
      /Espera un minuto/,
    )
    expect(sendLinkErrorMessage('over_request_rate_limit')).toBe(
      RATE_LIMITED_MESSAGE,
    )
  })

  it('lo demás es un fallo genérico, en español', () => {
    expect(sendLinkErrorMessage('unexpected_failure')).toMatch(/No se pudo/)
    expect(sendLinkErrorMessage(null)).toMatch(/No se pudo/)
  })
})

describe('linkSentMessage', () => {
  it('nombra el correo y avisa que vence', () => {
    const m = linkSentMessage('ana@importadora.bo')
    expect(m).toContain('ana@importadora.bo')
    expect(m).toMatch(/1 hora/)
  })
})
