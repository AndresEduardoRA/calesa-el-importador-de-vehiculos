import { beforeEach, describe, expect, it, vi } from 'vitest'

// `redirect()` lanza en Next: acá también, para que un éxito no pueda confundirse con un retorno.
vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`)
  }),
}))
vi.mock('@/features/auth/lib/verify-link-and-set-password', () => ({
  verifyLinkAndSetPassword: vi.fn(),
  setPasswordWithSession: vi.fn(),
}))

import {
  setPasswordWithSession,
  verifyLinkAndSetPassword,
} from '@/features/auth/lib/verify-link-and-set-password'
import { INVITATION_LINK_DEAD_MESSAGE } from '@/features/auth/lib/invitation'
import { RECOVERY_LINK_DEAD_MESSAGE } from '@/features/auth/lib/recovery'
import { acceptInvitation, finishInvitationPassword } from './accept-invitation'
import { finishPasswordReset, resetPassword } from './reset-password'

const FAILURE = { error: 'x', kind: 'password' } as const

beforeEach(() => {
  vi.resetAllMocks()
})

describe('resetPassword (restablecer la contraseña)', () => {
  it('verifica un enlace de tipo recovery, con el mensaje de recuperación, y CIERRA las otras sesiones', async () => {
    vi.mocked(verifyLinkAndSetPassword).mockResolvedValue(FAILURE)
    await resetPassword('h', 'Clave12345', 'Clave12345')
    expect(verifyLinkAndSetPassword).toHaveBeenCalledWith({
      type: 'recovery',
      tokenHash: 'h',
      password: 'Clave12345',
      confirmation: 'Clave12345',
      linkDeadMessage: RECOVERY_LINK_DEAD_MESSAGE,
      closeOtherSessions: true,
    })
  })

  it('devuelve el fallo tal cual (la pantalla decide qué mostrar) y no redirige', async () => {
    vi.mocked(verifyLinkAndSetPassword).mockResolvedValue(FAILURE)
    await expect(resetPassword('h', 'a', 'a')).resolves.toEqual(FAILURE)
  })

  it('un éxito redirige a /dashboard (un bloqueado cae después en /bloqueado, por requireProfile)', async () => {
    vi.mocked(verifyLinkAndSetPassword).mockResolvedValue(null)
    await expect(resetPassword('h', 'a', 'a')).rejects.toThrow(
      'NEXT_REDIRECT:/dashboard',
    )
  })

  it('el modo «sólo contraseña» también cierra las otras sesiones y redirige', async () => {
    vi.mocked(setPasswordWithSession).mockResolvedValue(null)
    await expect(finishPasswordReset('a', 'a')).rejects.toThrow(
      'NEXT_REDIRECT:/dashboard',
    )
    expect(setPasswordWithSession).toHaveBeenCalledWith({
      password: 'a',
      confirmation: 'a',
      linkDeadMessage: RECOVERY_LINK_DEAD_MESSAGE,
      closeOtherSessions: true,
    })
  })
})

describe('acceptInvitation (la invitación sigue igual: type invite, sin cerrar sesiones)', () => {
  it('verifica un enlace invite con el mensaje de la invitación', async () => {
    vi.mocked(verifyLinkAndSetPassword).mockResolvedValue(FAILURE)
    await acceptInvitation('h', 'Clave12345', 'Clave12345')
    expect(verifyLinkAndSetPassword).toHaveBeenCalledWith({
      type: 'invite',
      tokenHash: 'h',
      password: 'Clave12345',
      confirmation: 'Clave12345',
      linkDeadMessage: INVITATION_LINK_DEAD_MESSAGE,
      closeOtherSessions: false,
    })
  })

  it('un éxito redirige a /dashboard; un fallo se devuelve', async () => {
    vi.mocked(verifyLinkAndSetPassword).mockResolvedValueOnce(null)
    await expect(acceptInvitation('h', 'a', 'a')).rejects.toThrow(
      'NEXT_REDIRECT:/dashboard',
    )
    vi.mocked(setPasswordWithSession).mockResolvedValueOnce(FAILURE)
    await expect(finishInvitationPassword('a', 'a')).resolves.toEqual(FAILURE)
  })
})
