import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/claims', () => ({ getSessionUser: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { SAME_PASSWORD_MESSAGE } from './invitation'
import {
  PASSWORD_MISMATCH_MESSAGE,
  WEAK_PASSWORD_MESSAGE,
} from './password-rules'
import {
  setPasswordWithSession,
  verifyLinkAndSetPassword,
} from './verify-link-and-set-password'

const DEAD = 'enlace muerto (texto de la pantalla)'
const STRONG = 'Clave12345'

function authClient(
  opts: {
    verify?: { code?: string } | null
    update?: { code?: string } | null
    signOut?: { code?: string } | null
  } = {},
) {
  const auth = {
    verifyOtp: vi.fn(async () => ({ error: opts.verify ?? null })),
    updateUser: vi.fn(async () => ({ error: opts.update ?? null })),
    signOut: vi.fn(async () => ({ error: opts.signOut ?? null })),
  }
  vi.mocked(createClient).mockResolvedValue({ auth } as never)
  return auth
}

const base = {
  password: STRONG,
  confirmation: STRONG,
  linkDeadMessage: DEAD,
  closeOtherSessions: true,
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('verifyLinkAndSetPassword', () => {
  it('una contraseña débil NO gasta el enlace: ni siquiera se crea el cliente', async () => {
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
      password: 'corta1',
      confirmation: 'corta1',
    })
    expect(res).toEqual({ error: WEAK_PASSWORD_MESSAGE, kind: 'password' })
    expect(createClient).not.toHaveBeenCalled()
  })

  it('una confirmación distinta tampoco gasta el enlace', async () => {
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
      confirmation: 'Otra12345',
    })
    expect(res).toEqual({ error: PASSWORD_MISMATCH_MESSAGE, kind: 'password' })
    expect(createClient).not.toHaveBeenCalled()
  })

  it('sin token_hash el enlace no sirve', async () => {
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: '',
    })
    expect(res).toEqual({ error: DEAD, kind: 'link' })
    expect(createClient).not.toHaveBeenCalled()
  })

  it('pasa el type a verifyOtp: recovery para restablecer, invite para la invitación', async () => {
    const auth = authClient()
    await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h1',
    })
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      type: 'recovery',
      token_hash: 'h1',
    })
    await verifyLinkAndSetPassword({ ...base, type: 'invite', tokenHash: 'h2' })
    expect(auth.verifyOtp).toHaveBeenLastCalledWith({
      type: 'invite',
      token_hash: 'h2',
    })
  })

  it('un enlace vencido o ya usado (verifyOtp falla) dice que no sirve y no toca la contraseña', async () => {
    const auth = authClient({ verify: { code: 'otp_expired' } })
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
    })
    expect(res).toEqual({ error: DEAD, kind: 'link' })
    expect(auth.updateUser).not.toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('éxito: verifica, guarda y DESPUÉS cierra las otras sesiones (scope others), en ese orden', async () => {
    const auth = authClient()
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
    })
    expect(res).toBeNull()
    expect(auth.updateUser).toHaveBeenCalledWith({ password: STRONG })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
    const order = [auth.verifyOtp, auth.updateUser, auth.signOut].map(
      (f) => f.mock.invocationCallOrder[0] as number,
    )
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('la invitación no cierra sesiones (una cuenta recién aceptada no tiene otras)', async () => {
    const auth = authClient()
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'invite',
      tokenHash: 'h',
      closeOtherSessions: false,
    })
    expect(res).toBeNull()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('same_password: el enlace ya está verificado, así que pasa a «sólo contraseña» (session) y NO cierra sesiones', async () => {
    const auth = authClient({ update: { code: 'same_password' } })
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
    })
    expect(res).toEqual({ error: SAME_PASSWORD_MESSAGE, kind: 'session' })
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('si cerrar las otras sesiones falla, la contraseña ya cambió: es un éxito y queda registrado', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    authClient({ signOut: { code: 'unexpected_failure' } })
    const res = await verifyLinkAndSetPassword({
      ...base,
      type: 'recovery',
      tokenHash: 'h',
    })
    expect(res).toBeNull()
    expect(log).toHaveBeenCalled()
  })
})

describe('setPasswordWithSession', () => {
  it('sin sesión (el enlace nunca se verificó o la sesión se perdió) el enlace no sirve', async () => {
    const auth = authClient()
    vi.mocked(getSessionUser).mockResolvedValue(null)
    const res = await setPasswordWithSession(base)
    expect(res).toEqual({ error: DEAD, kind: 'link' })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('con sesión guarda la contraseña y cierra las otras sesiones', async () => {
    const auth = authClient()
    vi.mocked(getSessionUser).mockResolvedValue({ id: 'u1' } as never)
    const res = await setPasswordWithSession(base)
    expect(res).toBeNull()
    expect(auth.verifyOtp).not.toHaveBeenCalled()
    expect(auth.updateUser).toHaveBeenCalledWith({ password: STRONG })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
  })

  it('una contraseña débil se rechaza antes de mirar la sesión', async () => {
    const res = await setPasswordWithSession({
      ...base,
      password: 'sinnumeros',
      confirmation: 'sinnumeros',
    })
    expect(res?.kind).toBe('password')
    expect(createClient).not.toHaveBeenCalled()
  })
})
