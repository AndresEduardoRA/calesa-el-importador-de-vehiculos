import { describe, expect, it } from 'vitest'

import {
  INVITATION_LINK_DEAD_MESSAGE,
  PASSWORD_NOT_SAVED_MESSAGE,
  invitationPageState,
  invitationRedirectFromRoot,
  passwordUpdateErrorMessage,
} from './invitation'
import { WEAK_PASSWORD_MESSAGE } from './password-rules'

describe('invitationPageState', () => {
  it('con token_hash y type=invite muestra el formulario', () => {
    expect(invitationPageState({ token_hash: 'abc', type: 'invite' })).toEqual({
      usable: true,
      tokenHash: 'abc',
    })
  })

  it('sin token, con otro type o con un error de Auth, el enlace ya no sirve', () => {
    expect(invitationPageState({})).toEqual({ usable: false })
    expect(invitationPageState({ token_hash: 'abc' })).toEqual({
      usable: false,
    })
    expect(
      invitationPageState({ token_hash: 'abc', type: 'recovery' }),
    ).toEqual({ usable: false })
    expect(
      invitationPageState({
        token_hash: 'abc',
        type: 'invite',
        error_code: 'otp_expired',
      }),
    ).toEqual({ usable: false })
    expect(
      invitationPageState({
        error: 'access_denied',
        error_code: 'otp_expired',
      }),
    ).toEqual({ usable: false })
  })

  it('un parámetro repetido toma el primero', () => {
    expect(
      invitationPageState({ token_hash: ['uno', 'dos'], type: ['invite'] }),
    ).toEqual({ usable: true, tokenHash: 'uno' })
  })
})

describe('invitationRedirectFromRoot', () => {
  it('reenvía /?token_hash&type=invite a la página de la invitación, conservando el token', () => {
    expect(
      invitationRedirectFromRoot({ token_hash: 'a b&c', type: 'invite' }),
    ).toBe('/auth/invitacion?token_hash=a%20b%26c&type=invite')
  })

  it('no toca la raíz normal ni otros tipos de enlace', () => {
    expect(invitationRedirectFromRoot({})).toBeNull()
    expect(
      invitationRedirectFromRoot({ token_hash: 'a', type: 'recovery' }),
    ).toBeNull()
    expect(invitationRedirectFromRoot({ type: 'invite' })).toBeNull()
  })
})

describe('mensajes', () => {
  it('weak_password usa la regla; lo demás, el genérico', () => {
    expect(passwordUpdateErrorMessage('weak_password')).toBe(
      WEAK_PASSWORD_MESSAGE,
    )
    expect(passwordUpdateErrorMessage('same_password')).toBe(
      PASSWORD_NOT_SAVED_MESSAGE,
    )
    expect(passwordUpdateErrorMessage(undefined)).toBe(
      PASSWORD_NOT_SAVED_MESSAGE,
    )
  })

  it('el enlace muerto manda a pedirle otro al administrador', () => {
    expect(INVITATION_LINK_DEAD_MESSAGE).toMatch(/administrador/)
  })
})
