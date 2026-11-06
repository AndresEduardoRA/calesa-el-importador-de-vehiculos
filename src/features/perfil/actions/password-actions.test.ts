import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/ephemeral', () => ({ createEphemeralClient: vi.fn() }))
vi.mock('@/features/auth/lib/auth', () => ({ getCurrentProfile: vi.fn() }))
vi.mock('@/features/auth/lib/send-recovery-email', () => ({
  sendRecoveryEmail: vi.fn(),
}))

import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createEphemeralClient } from '@/lib/supabase/ephemeral'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { sendRecoveryEmail } from '@/features/auth/lib/send-recovery-email'
import { SAME_PASSWORD_MESSAGE } from '@/features/auth/lib/invitation'
import {
  PASSWORD_MISMATCH_MESSAGE,
  WEAK_PASSWORD_MESSAGE,
} from '@/features/auth/lib/password-rules'
import { RATE_LIMITED_MESSAGE } from '@/features/auth/lib/login-errors'
import {
  CURRENT_PASSWORD_REQUIRED_MESSAGE,
  CURRENT_PASSWORD_WRONG_MESSAGE,
  OTHER_SESSIONS_WARNING,
} from '@/features/perfil/lib/password'
import { changePassword, sendMyPasswordLink } from './password-actions'

const OLD = 'Vieja12345'
const NEW = 'Nueva98765'

function profile(over: { is_blocked?: boolean } = {}) {
  vi.mocked(getCurrentProfile).mockResolvedValue({
    id: 'u1',
    email: 'ana@importadora.bo',
    is_blocked: false,
    ...over,
  } as never)
}

/** Cliente sin sesión: sólo lo que usa la comprobación de la contraseña actual. */
function probeClient(opts: { signIn?: { code?: string } | null } = {}) {
  const auth = {
    signInWithPassword: vi.fn(async () => ({ error: opts.signIn ?? null })),
    signOut: vi.fn(async () => ({ error: null })),
  }
  vi.mocked(createEphemeralClient).mockReturnValue({ auth } as never)
  return auth
}

/** Cliente de la request (la sesión real). */
function sessionClient(
  opts: {
    update?: { code?: string } | null
    others?: { code?: string } | null
  } = {},
) {
  const auth = {
    updateUser: vi.fn(async () => ({ error: opts.update ?? null })),
    signOut: vi.fn(async () => ({ error: opts.others ?? null })),
  }
  vi.mocked(createClient).mockResolvedValue({ auth } as never)
  return auth
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(headers).mockResolvedValue(
    new Headers({ origin: 'http://localhost:3210' }) as never,
  )
})

describe('changePassword', () => {
  it('sin sesión no toca Auth', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue(null)
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ error: 'No autenticado' })
    expect(createEphemeralClient).not.toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('un bloqueado no cambia la contraseña (updateUser pega a GoTrue y la RLS no lo frena)', async () => {
    profile({ is_blocked: true })
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ error: 'No autenticado' })
    expect(createEphemeralClient).not.toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })

  it.each([
    ['débil', OLD, 'corta1', 'corta1', WEAK_PASSWORD_MESSAGE],
    ['no coincide', OLD, NEW, 'Otra123456', PASSWORD_MISMATCH_MESSAGE],
    ['sin la actual', '', NEW, NEW, CURRENT_PASSWORD_REQUIRED_MESSAGE],
    ['igual a la actual', NEW, NEW, NEW, SAME_PASSWORD_MESSAGE],
  ])(
    'contraseña %s: se rechaza antes de tocar Auth',
    async (_caso, current, next, confirmation, message) => {
      profile()
      const res = await changePassword(current, next, confirmation)
      expect(res).toEqual({ error: message })
      expect(createEphemeralClient).not.toHaveBeenCalled()
      expect(createClient).not.toHaveBeenCalled()
    },
  )

  it('la actual incorrecta NO cambia nada: no hay updateUser ni cierre de sesiones', async () => {
    profile()
    const probe = probeClient({ signIn: { code: 'invalid_credentials' } })
    const session = sessionClient()
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ error: CURRENT_PASSWORD_WRONG_MESSAGE })
    expect(probe.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@importadora.bo',
      password: OLD,
    })
    expect(session.updateUser).not.toHaveBeenCalled()
    expect(session.signOut).not.toHaveBeenCalled()
  })

  it('«sin contraseña» (sólo Google) recibe el mismo mensaje que una contraseña mala, y el mensaje señala el enlace por correo', async () => {
    profile()
    probeClient({ signIn: { code: 'invalid_credentials' } })
    sessionClient()
    const res = await changePassword(OLD, NEW, NEW)
    expect(res.error).toMatch(/enlace por correo/)
    expect(res.error).toMatch(/Google/)
  })

  it('el límite de intentos de Auth se dice, en español', async () => {
    profile()
    probeClient({ signIn: { code: 'over_request_rate_limit' } })
    sessionClient()
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ error: RATE_LIMITED_MESSAGE })
  })

  it('éxito: comprueba la actual SIN sesión, cierra esa comprobación, guarda y cierra las otras sesiones, en ese orden', async () => {
    profile()
    const probe = probeClient()
    const session = sessionClient()
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ ok: true })
    expect(probe.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(session.updateUser).toHaveBeenCalledWith({ password: NEW })
    expect(session.signOut).toHaveBeenCalledWith({ scope: 'others' })
    const order = [
      probe.signInWithPassword,
      probe.signOut,
      session.updateUser,
      session.signOut,
    ].map((f) => f.mock.invocationCallOrder[0] as number)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('la comprobación nunca usa el cliente de la request (reemplazaría las cookies de la sesión real)', async () => {
    profile()
    const probe = probeClient({ signIn: { code: 'invalid_credentials' } })
    const session = sessionClient()
    await changePassword(OLD, NEW, NEW)
    expect(probe.signInWithPassword).toHaveBeenCalledTimes(1)
    expect(session.updateUser).not.toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('si GoTrue rechaza la nueva (same_password), lo dice y no cierra sesiones', async () => {
    profile()
    probeClient()
    const session = sessionClient({ update: { code: 'same_password' } })
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ error: SAME_PASSWORD_MESSAGE })
    expect(session.signOut).not.toHaveBeenCalled()
  })

  it('si no se pueden cerrar las otras sesiones, la contraseña ya cambió: ok con aviso', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    profile()
    probeClient()
    sessionClient({ others: { code: 'unexpected_failure' } })
    const res = await changePassword(OLD, NEW, NEW)
    expect(res).toEqual({ ok: true, warning: OTHER_SESSIONS_WARNING })
  })
})

describe('sendMyPasswordLink', () => {
  it('sin sesión o bloqueado no manda nada', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue(null)
    expect(await sendMyPasswordLink()).toEqual({ error: 'No autenticado' })
    profile({ is_blocked: true })
    expect(await sendMyPasswordLink()).toEqual({ error: 'No autenticado' })
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
  })

  it('manda el enlace al correo de la SESIÓN (no a uno que venga del cliente) y a este origen', async () => {
    profile()
    vi.mocked(sendRecoveryEmail).mockResolvedValue(null)
    const res = await sendMyPasswordLink()
    expect(res).toEqual({ ok: true })
    expect(sendRecoveryEmail).toHaveBeenCalledWith(
      'ana@importadora.bo',
      'http://localhost:3210',
    )
  })

  it('acá sí dice el límite de correos: quien pide ya está autenticado y el correo es el suyo', async () => {
    profile()
    vi.mocked(sendRecoveryEmail).mockResolvedValue({
      code: 'over_email_send_rate_limit',
    })
    const res = await sendMyPasswordLink()
    expect(res.error).toMatch(/Espera un minuto/)
  })

  it('sin forma de saber el origen no manda nada', async () => {
    profile()
    vi.mocked(headers).mockResolvedValue(new Headers() as never)
    const res = await sendMyPasswordLink()
    expect(res.error).toMatch(/dirección del panel/)
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
  })
})
