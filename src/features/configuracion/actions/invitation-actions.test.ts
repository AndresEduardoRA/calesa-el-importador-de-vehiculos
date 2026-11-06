import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/features/auth/lib/auth', () => ({ checkAdminOrOwner: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  ALREADY_ACCEPTED_MESSAGE,
  MARK_SENT_FAILED_WARNING,
  REVOKE_USER_NOT_DELETED_WARNING,
  RESEND_FAILED_MESSAGE,
} from '../lib/invitations'
import {
  inviteMember,
  resendInvitation,
  revokeInvitation,
} from './invitation-actions'

interface RpcResult {
  data?: unknown
  error?: { code?: string; message: string } | null
}

/** Cliente con la sesión del usuario: sólo `rpc`, con una respuesta por nombre. */
function sessionClient(responses: Record<string, RpcResult>) {
  const rpc = vi.fn(async (name: string) => {
    const r = responses[name]
    if (!r) {
      throw new Error(`rpc inesperada ${name}`)
    }
    return { data: r.data ?? null, error: r.error ?? null }
  })
  vi.mocked(createClient).mockResolvedValue({ rpc } as never)
  return rpc
}

/** Cliente de servicio (`auth.admin`). */
function adminClient(opts: {
  invite?: { code?: string; message: string } | null
  del?: { code?: string; message: string } | null
}) {
  const inviteUserByEmail = vi.fn(async () => ({ error: opts.invite ?? null }))
  const deleteUser = vi.fn(async () => ({ error: opts.del ?? null }))
  vi.mocked(createAdminClient).mockReturnValue({
    auth: { admin: { inviteUserByEmail, deleteUser } },
  } as never)
  return { inviteUserByEmail, deleteUser }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(checkAdminOrOwner).mockResolvedValue(null)
  vi.mocked(headers).mockResolvedValue(
    new Headers({ origin: 'http://localhost:3210' }) as never,
  )
})

describe('inviteMember', () => {
  it('sin ser admin ni dueño no toca nada', async () => {
    vi.mocked(checkAdminOrOwner).mockResolvedValue('Sin permisos')
    const res = await inviteMember('a@b.co', 'role-1')
    expect(res).toEqual({ error: 'Sin permisos' })
    expect(createClient).not.toHaveBeenCalled()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  it('un correo con mala forma se rechaza antes de llamar a la base', async () => {
    const res = await inviteMember('no-es-un-correo', 'role-1')
    expect(res.error).toBe('Escribe un correo válido.')
    expect(createClient).not.toHaveBeenCalled()
  })

  it('si la RPC rechaza (rol no dominado, cuenta existente…) el cliente de servicio NO se llama', async () => {
    sessionClient({
      team_invitation_create: {
        error: {
          code: '42501',
          message: 'No podés invitar con el rol "Dueño"',
        },
      },
    })
    const admin = adminClient({})
    const res = await inviteMember('a@b.co', 'owner')
    expect(res.error).toMatch(/No podés invitar/)
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled()
    expect(createAdminClient).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('invita con el correo normalizado y la página de aceptar del origen del pedido, sin metadata', async () => {
    const rpc = sessionClient({ team_invitation_create: { data: 'inv-1' } })
    const admin = adminClient({})
    const res = await inviteMember('  Persona@Correo.COM ', 'admin-role')
    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('team_invitation_create', {
      p_email: 'persona@correo.com',
      p_role_id: 'admin-role',
    })
    // Segundo argumento: SÓLO redirectTo. Ni `data` ni rol: el rol vive en la invitación.
    expect(admin.inviteUserByEmail).toHaveBeenCalledWith('persona@correo.com', {
      redirectTo: 'http://localhost:3210/auth/invitacion',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })

  it('si el correo falla, retira la invitación con motivo `envio_fallido` y lo dice', async () => {
    const rpc = sessionClient({
      team_invitation_create: { data: 'inv-1' },
      team_invitation_revoke: { data: null },
    })
    adminClient({
      invite: { code: 'over_email_send_rate_limit', message: 'rate' },
    })
    const res = await inviteMember('a@b.co', 'advisor-role')
    expect(res.error).toMatch(/límite de correos/)
    expect(rpc).toHaveBeenCalledWith('team_invitation_revoke', {
      p_id: 'inv-1',
      p_reason: 'envio_fallido',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })
})

describe('resendInvitation', () => {
  it('si la RPC rechaza con un conflicto, no manda correo, avisa y revalida la lista', async () => {
    sessionClient({
      team_invitation_resend: {
        error: {
          code: 'PT409',
          message: 'La invitación ya no está pendiente.',
        },
      },
    })
    const admin = adminClient({})
    const res = await resendInvitation('inv-1')
    expect(res).toMatchObject({ conflict: true })
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })

  it('reenvía y, sólo después de que el correo salió, registra el reenvío', async () => {
    const rpc = sessionClient({
      team_invitation_resend: { data: 'persona@correo.com' },
      team_invitation_mark_sent: { data: null },
    })
    const admin = adminClient({})
    const res = await resendInvitation('inv-1')
    expect(res).toEqual({ ok: true })
    expect(admin.inviteUserByEmail).toHaveBeenCalledWith('persona@correo.com', {
      redirectTo: 'http://localhost:3210/auth/invitacion',
    })
    const names = rpc.mock.calls.map((c) => c[0])
    expect(names).toEqual([
      'team_invitation_resend',
      'team_invitation_mark_sent',
    ])
  })

  it('si el correo falla NO registra el reenvío (no deja «enviada hace 0 min»)', async () => {
    const rpc = sessionClient({
      team_invitation_resend: { data: 'persona@correo.com' },
    })
    adminClient({ invite: { code: 'unexpected_failure', message: 'smtp' } })
    const res = await resendInvitation('inv-1')
    expect(res.error).toBe(RESEND_FAILED_MESSAGE)
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['team_invitation_resend'])
  })

  it('si la persona aceptó mientras tanto (email_exists), lo dice como conflicto y revalida', async () => {
    sessionClient({ team_invitation_resend: { data: 'persona@correo.com' } })
    adminClient({ invite: { code: 'email_exists', message: 'exists' } })
    const res = await resendInvitation('inv-1')
    expect(res).toEqual({ error: ALREADY_ACCEPTED_MESSAGE, conflict: true })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })

  it('si el correo salió pero no se pudo registrar, devuelve ok con aviso y revalida', async () => {
    sessionClient({
      team_invitation_resend: { data: 'persona@correo.com' },
      team_invitation_mark_sent: { error: { message: 'boom' } },
    })
    adminClient({})
    const res = await resendInvitation('inv-1')
    expect(res).toEqual({ ok: true, warning: MARK_SENT_FAILED_WARNING })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })
})

describe('revokeInvitation', () => {
  it('si la RPC rechaza, no borra ningún usuario de auth', async () => {
    sessionClient({
      team_invitation_revoke: {
        error: { code: 'PT409', message: 'La persona ya aceptó la invitación' },
      },
    })
    const admin = adminClient({})
    const res = await revokeInvitation('inv-1')
    expect(res).toMatchObject({ conflict: true })
    expect(admin.deleteUser).not.toHaveBeenCalled()
  })

  it('retira la invitación y borra el usuario de auth que devolvió la RPC', async () => {
    const rpc = sessionClient({
      team_invitation_revoke: { data: 'auth-user-1' },
    })
    const admin = adminClient({})
    const res = await revokeInvitation('inv-1')
    expect(res).toEqual({ ok: true })
    // `p_reason` no se manda: es opcional en la RPC.
    expect(rpc).toHaveBeenCalledWith('team_invitation_revoke', {
      p_id: 'inv-1',
    })
    expect(admin.deleteUser).toHaveBeenCalledWith('auth-user-1')
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })

  it('sin usuario de auth todavía (la RPC devuelve null) no llama a deleteUser', async () => {
    sessionClient({ team_invitation_revoke: { data: null } })
    const admin = adminClient({})
    const res = await revokeInvitation('inv-1')
    expect(res).toEqual({ ok: true })
    expect(admin.deleteUser).not.toHaveBeenCalled()
  })

  it('si no se pudo borrar el usuario, devuelve ok con aviso y revalida igual', async () => {
    sessionClient({ team_invitation_revoke: { data: 'auth-user-1' } })
    adminClient({ del: { message: 'boom' } })
    const res = await revokeInvitation('inv-1')
    expect(res).toEqual({ ok: true, warning: REVOKE_USER_NOT_DELETED_WARNING })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })
})
