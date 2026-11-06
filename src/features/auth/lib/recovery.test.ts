import { describe, expect, it } from 'vitest'

import {
  RECOVERY_COOLDOWN_SECONDS,
  RECOVERY_LINK_DEAD_MESSAGE,
  RECOVERY_REQUESTED_MESSAGE,
  RECOVERY_REQUEST_PATH,
  RECOVERY_RESET_PATH,
  cooldownStorageKey,
  isValidEmail,
  normalizeEmail,
  recoveryPageState,
  recoveryRedirectUrl,
  recoveryRequested,
  secondsLeft,
} from './recovery'

describe('normalizeEmail / isValidEmail', () => {
  it('recorta y pasa a minúsculas (GoTrue guarda el correo en minúsculas)', () => {
    expect(normalizeEmail('  Persona@Correo.COM ')).toBe('persona@correo.com')
  })

  it('acepta un correo normal y rechaza lo que no tiene forma de correo', () => {
    expect(isValidEmail('ana@example.com')).toBe(true)
    expect(isValidEmail(' ANA@Example.com ')).toBe(true)
    for (const bad of [
      '',
      'ana',
      'ana@',
      '@example.com',
      'ana@example',
      'a b@c.com',
    ]) {
      expect(isValidEmail(bad)).toBe(false)
    }
  })
})

describe('recoveryRedirectUrl', () => {
  it('apunta a la pantalla de contraseña nueva, sin barras de más', () => {
    expect(recoveryRedirectUrl('http://localhost:3210')).toBe(
      `http://localhost:3210${RECOVERY_RESET_PATH}`,
    )
    expect(recoveryRedirectUrl('https://panel.example.com//')).toBe(
      'https://panel.example.com/auth/restablecer',
    )
  })

  it('las dos pantallas son distintas y están bajo /auth', () => {
    expect(RECOVERY_REQUEST_PATH).toBe('/auth/recuperar')
    expect(RECOVERY_RESET_PATH).toBe('/auth/restablecer')
  })
})

describe('recoveryPageState', () => {
  it('sólo acepta un enlace de tipo recovery', () => {
    expect(recoveryPageState({ token_hash: 'abc', type: 'recovery' })).toEqual({
      usable: true,
      tokenHash: 'abc',
    })
    expect(recoveryPageState({ token_hash: 'abc', type: 'invite' })).toEqual({
      usable: false,
    })
  })
})

describe('la respuesta de pedir el enlace', () => {
  it('es siempre la misma: un objeto igual en cada llamada', () => {
    expect(recoveryRequested()).toEqual({
      ok: true,
      retryAfter: RECOVERY_COOLDOWN_SECONDS,
    })
    expect(recoveryRequested()).toEqual(recoveryRequested())
  })

  it('el texto no afirma que la cuenta exista', () => {
    expect(RECOVERY_REQUESTED_MESSAGE).toMatch(/^Si el correo está registrado/)
    expect(RECOVERY_REQUESTED_MESSAGE).toMatch(/1 hora/)
  })

  it('el enlace muerto ofrece pedir otro (no manda al administrador, como la invitación)', () => {
    expect(RECOVERY_LINK_DEAD_MESSAGE).toMatch(/venció o ya se usó/)
    expect(RECOVERY_LINK_DEAD_MESSAGE).not.toMatch(/administrador/)
  })

  it('espera 60 s entre pedidos (el max_frequency por defecto de Auth alojado)', () => {
    expect(RECOVERY_COOLDOWN_SECONDS).toBe(60)
  })
})

describe('cuenta atrás', () => {
  it('la clave de almacenamiento es por correo normalizado', () => {
    expect(cooldownStorageKey(' Ana@Example.com ')).toBe(
      cooldownStorageKey('ana@example.com'),
    )
    expect(cooldownStorageKey('a@example.com')).not.toBe(
      cooldownStorageKey('b@example.com'),
    )
  })

  it('secondsLeft redondea hacia arriba y nunca baja de cero', () => {
    expect(secondsLeft(10_000, 0)).toBe(10)
    expect(secondsLeft(10_001, 0)).toBe(11)
    expect(secondsLeft(500, 0)).toBe(1)
    expect(secondsLeft(0, 5_000)).toBe(0)
    expect(secondsLeft(0, 0)).toBe(0)
  })
})
