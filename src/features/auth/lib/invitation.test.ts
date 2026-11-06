import { describe, expect, it } from 'vitest'

import {
  INVITATION_LINK_DEAD_MESSAGE,
  PASSWORD_NOT_SAVED_MESSAGE,
  SAME_PASSWORD_MESSAGE,
  authLinkRedirectFromRoot,
  invitationPageState,
  linkPageState,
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

describe('linkPageState (el mismo patrón para la invitación y para restablecer)', () => {
  it('cada pantalla sólo acepta el type que le corresponde', () => {
    expect(
      linkPageState({ token_hash: 'abc', type: 'recovery' }, 'recovery'),
    ).toEqual({ usable: true, tokenHash: 'abc' })
    expect(
      linkPageState({ token_hash: 'abc', type: 'invite' }, 'recovery'),
    ).toEqual({ usable: false })
    expect(
      linkPageState({ token_hash: 'abc', type: 'recovery' }, 'invite'),
    ).toEqual({ usable: false })
  })

  it('restablecer: sin token, vencido (error_code) o usado, el enlace ya no sirve', () => {
    expect(linkPageState({}, 'recovery')).toEqual({ usable: false })
    expect(
      linkPageState(
        { token_hash: 'abc', type: 'recovery', error_code: 'otp_expired' },
        'recovery',
      ),
    ).toEqual({ usable: false })
    expect(linkPageState({ error: 'access_denied' }, 'recovery')).toEqual({
      usable: false,
    })
  })
})

describe('authLinkRedirectFromRoot', () => {
  it('reenvía /?token_hash&type=invite a la página de la invitación, conservando el token', () => {
    expect(
      authLinkRedirectFromRoot({ token_hash: 'a b&c', type: 'invite' }),
    ).toBe('/auth/invitacion?token_hash=a%20b%26c&type=invite')
  })

  it('reenvía /?token_hash&type=recovery a restablecer, conservando el token', () => {
    expect(
      authLinkRedirectFromRoot({ token_hash: 'a b&c', type: 'recovery' }),
    ).toBe('/auth/restablecer?token_hash=a%20b%26c&type=recovery')
  })

  it('no toca la raíz normal ni otros tipos de enlace', () => {
    expect(authLinkRedirectFromRoot({})).toBeNull()
    expect(
      authLinkRedirectFromRoot({ token_hash: 'a', type: 'magiclink' }),
    ).toBeNull()
    expect(authLinkRedirectFromRoot({ type: 'invite' })).toBeNull()
    expect(authLinkRedirectFromRoot({ token_hash: 'a' })).toBeNull()
  })
})

describe('mensajes', () => {
  it('weak_password y same_password tienen su texto; lo demás, el genérico', () => {
    expect(passwordUpdateErrorMessage('weak_password')).toBe(
      WEAK_PASSWORD_MESSAGE,
    )
    expect(passwordUpdateErrorMessage('same_password')).toBe(
      SAME_PASSWORD_MESSAGE,
    )
    expect(SAME_PASSWORD_MESSAGE).toMatch(/distinta/)
    expect(passwordUpdateErrorMessage('unexpected_failure')).toBe(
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
