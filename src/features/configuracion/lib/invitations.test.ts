import { describe, expect, it } from 'vitest'

import {
  INVITATION_PATH,
  NOT_DOMINATED_REASON,
  inviteErrorMessage,
  inviteRedirectUrl,
  invitableRoleOptions,
  invitationLinkState,
  isValidInviteEmail,
  normalizeInviteEmail,
  resolveRequestOrigin,
} from './invitations'

const role = (
  id: string,
  sortOrder: number,
  over: Partial<{ isSystem: boolean; isDominated: boolean }> = {},
) => ({
  id,
  name: id,
  sortOrder,
  isSystem: true,
  isDominated: true,
  ...over,
})

describe('normalizeInviteEmail / isValidInviteEmail', () => {
  it('recorta y pasa a minúsculas', () => {
    expect(normalizeInviteEmail('  Persona@Correo.COM ')).toBe(
      'persona@correo.com',
    )
  })

  it('acepta una dirección con forma de correo y rechaza el resto', () => {
    expect(isValidInviteEmail('a@b.co')).toBe(true)
    expect(isValidInviteEmail(' A@B.CO ')).toBe(true)
    for (const bad of ['', 'a', 'a@', '@b.co', 'a@b', 'a b@c.co', 'a@@b.co']) {
      expect(isValidInviteEmail(bad), bad).toBe(false)
    }
  })
})

describe('invitableRoleOptions', () => {
  it('sólo ofrece los roles base, del más alto al más bajo', () => {
    const opts = invitableRoleOptions([
      role('advisor', 10),
      role('extra', 5, { isSystem: false }),
      role('owner', 30),
      role('admin', 20),
    ])
    expect(opts.map((o) => o.id)).toEqual(['owner', 'admin', 'advisor'])
  })

  it('deshabilita, con el motivo, los que el invitador no domina', () => {
    const opts = invitableRoleOptions([
      role('owner', 30, { isDominated: false }),
      role('admin', 20),
    ])
    expect(opts[0]).toMatchObject({
      id: 'owner',
      disabled: true,
      reason: NOT_DOMINATED_REASON,
    })
    expect(opts[1]).toMatchObject({
      id: 'admin',
      disabled: false,
      reason: null,
    })
  })

  it('no muta la lista que recibe', () => {
    const roles = [role('advisor', 10), role('owner', 30)]
    invitableRoleOptions(roles)
    expect(roles.map((r) => r.id)).toEqual(['advisor', 'owner'])
  })
})

describe('invitationLinkState', () => {
  const sent = '2026-11-06T10:00:00.000Z'
  const at = (min: number) => new Date(sent).getTime() + min * 60_000

  it('vigente antes de la hora', () => {
    expect(invitationLinkState(sent, at(0))).toBe('active')
    expect(invitationLinkState(sent, at(59))).toBe('active')
  })

  it('vencido desde la hora exacta', () => {
    expect(invitationLinkState(sent, at(60))).toBe('expired')
    expect(invitationLinkState(sent, at(600))).toBe('expired')
  })

  it('una fecha ilegible cuenta como vencida', () => {
    expect(invitationLinkState('no es una fecha', at(0))).toBe('expired')
  })
})

describe('inviteRedirectUrl / resolveRequestOrigin', () => {
  it('arma la URL de la página de aceptar, sin barras de más', () => {
    expect(inviteRedirectUrl('http://localhost:3210')).toBe(
      `http://localhost:3210${INVITATION_PATH}`,
    )
    expect(inviteRedirectUrl('https://panel.example.com//')).toBe(
      'https://panel.example.com/auth/invitacion',
    )
  })

  it('prefiere Origin; si falta usa el host reenviado y su protocolo', () => {
    expect(
      resolveRequestOrigin({ origin: 'https://panel.example.com', host: 'x' }),
    ).toBe('https://panel.example.com')
    expect(
      resolveRequestOrigin({
        forwardedHost: 'panel.example.com',
        forwardedProto: 'https',
        host: 'interno:3000',
      }),
    ).toBe('https://panel.example.com')
  })

  it('sin Origin ni protocolo, localhost va por http y lo demás por https', () => {
    expect(resolveRequestOrigin({ host: 'localhost:3000' })).toBe(
      'http://localhost:3000',
    )
    expect(resolveRequestOrigin({ host: 'panel.example.com' })).toBe(
      'https://panel.example.com',
    )
  })

  it('sin nada que mirar devuelve null', () => {
    expect(resolveRequestOrigin({})).toBeNull()
  })
})

describe('inviteErrorMessage', () => {
  it('traduce los códigos de GoTrue conocidos', () => {
    expect(inviteErrorMessage('over_email_send_rate_limit')).toMatch(/límite/)
    expect(inviteErrorMessage('email_exists')).toMatch(/ya tiene una cuenta/)
    expect(inviteErrorMessage('email_address_invalid')).toMatch(/no es válido/)
  })

  it('un código desconocido o ausente dice que la invitación no quedó creada', () => {
    expect(inviteErrorMessage('unexpected_failure')).toMatch(/no quedó creada/)
    expect(inviteErrorMessage(undefined)).toMatch(/no quedó creada/)
  })
})
