import { beforeEach, describe, expect, it, vi } from 'vitest'

// `after()` corre el callback cuando la respuesta ya salió: acá se junta y se ejecuta a mano, para ver QUÉ pasa antes y después.
const pending: Array<() => Promise<void> | void> = []
vi.mock('next/server', () => ({
  after: vi.fn((fn: () => Promise<void> | void) => {
    pending.push(fn)
  }),
}))
vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('@/features/auth/queries/login-account', () => ({
  profileExistsByEmail: vi.fn(),
}))
vi.mock('@/features/auth/lib/send-recovery-email', () => ({
  sendRecoveryEmail: vi.fn(),
}))

import { headers } from 'next/headers'
import { profileExistsByEmail } from '@/features/auth/queries/login-account'
import { sendRecoveryEmail } from '@/features/auth/lib/send-recovery-email'
import {
  INVALID_EMAIL_MESSAGE,
  RECOVERY_COOLDOWN_SECONDS,
} from '@/features/auth/lib/recovery'
import { requestPasswordRecovery } from './request-recovery'

async function flushAfter() {
  const fns = pending.splice(0)
  for (const fn of fns) {
    await fn()
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  pending.length = 0
  vi.mocked(headers).mockResolvedValue(
    new Headers({ origin: 'http://localhost:3210' }) as never,
  )
  vi.mocked(sendRecoveryEmail).mockResolvedValue(null)
})

describe('requestPasswordRecovery — la respuesta no depende de la cuenta', () => {
  it('es EXACTAMENTE la misma para una cuenta, un correo inexistente y una lectura caída', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    vi.mocked(profileExistsByEmail).mockResolvedValueOnce(true)
    const existente = await requestPasswordRecovery('ana@example.com')
    vi.mocked(profileExistsByEmail).mockResolvedValueOnce(false)
    const inexistente = await requestPasswordRecovery('nadie@example.com')
    vi.mocked(profileExistsByEmail).mockResolvedValueOnce(null)
    const caida = await requestPasswordRecovery('otra@example.com')

    expect(existente).toEqual({
      ok: true,
      retryAfter: RECOVERY_COOLDOWN_SECONDS,
    })
    expect(inexistente).toEqual(existente)
    expect(caida).toEqual(existente)
  })

  it('no manda nada a quien no tiene cuenta (inexistente, invitación pendiente o revocada: no tienen perfil)', async () => {
    vi.mocked(profileExistsByEmail).mockResolvedValue(false)
    await requestPasswordRecovery('nadie@example.com')
    await flushAfter()
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
  })

  it('una lectura caída tampoco manda nada (y no se toma por «no hay cuenta»: la respuesta es la de siempre)', async () => {
    vi.mocked(profileExistsByEmail).mockResolvedValue(null)
    const res = await requestPasswordRecovery('ana@example.com')
    await flushAfter()
    expect(res.ok).toBe(true)
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
  })

  it('con cuenta manda un solo correo, al correo normalizado y a la página de este origen', async () => {
    vi.mocked(profileExistsByEmail).mockResolvedValue(true)
    await requestPasswordRecovery('  Ana@Example.COM ')
    await flushAfter()
    expect(profileExistsByEmail).toHaveBeenCalledWith('ana@example.com')
    expect(sendRecoveryEmail).toHaveBeenCalledTimes(1)
    expect(sendRecoveryEmail).toHaveBeenCalledWith(
      'ana@example.com',
      'http://localhost:3210',
    )
  })

  it('un bloqueado tiene perfil: recibe el enlace (recupera, entra y cae en /bloqueado)', async () => {
    // `profileExistsByEmail` no mira `is_blocked`: la cuenta bloqueada es una cuenta.
    vi.mocked(profileExistsByEmail).mockResolvedValue(true)
    await requestPasswordRecovery('bloqueado@importadora.bo')
    await flushAfter()
    expect(sendRecoveryEmail).toHaveBeenCalledTimes(1)
  })

  it('el envío corre DESPUÉS de la respuesta (after): la respuesta no espera a Auth ni al SMTP', async () => {
    vi.mocked(profileExistsByEmail).mockResolvedValue(true)
    await requestPasswordRecovery('ana@example.com')
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
    expect(pending).toHaveLength(1)
    await flushAfter()
    expect(sendRecoveryEmail).toHaveBeenCalledTimes(1)
  })

  it('un error de Auth —el límite de correos incluido— se registra y no cambia lo que ve quien pidió', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(profileExistsByEmail).mockResolvedValue(true)
    vi.mocked(sendRecoveryEmail).mockResolvedValue({
      code: 'over_email_send_rate_limit',
    })
    const res = await requestPasswordRecovery('ana@example.com')
    await flushAfter()
    expect(res).toEqual({ ok: true, retryAfter: RECOVERY_COOLDOWN_SECONDS })
    expect(log).toHaveBeenCalled()
  })

  it('sin forma de saber el origen no manda el enlace, y responde igual', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(headers).mockResolvedValue(new Headers() as never)
    vi.mocked(profileExistsByEmail).mockResolvedValue(true)
    const res = await requestPasswordRecovery('ana@example.com')
    await flushAfter()
    expect(res.ok).toBe(true)
    expect(sendRecoveryEmail).not.toHaveBeenCalled()
  })
})

describe('requestPasswordRecovery — el correo con mala forma', () => {
  it.each(['', '   ', 'no-es-un-correo', 'a@b', '@x.com', 'a b@c.com'])(
    'se rechaza %j antes de buscar nada',
    async (raw) => {
      const res = await requestPasswordRecovery(raw)
      expect(res).toEqual({ ok: false, error: INVALID_EMAIL_MESSAGE })
      expect(profileExistsByEmail).not.toHaveBeenCalled()
      expect(sendRecoveryEmail).not.toHaveBeenCalled()
    },
  )
})
