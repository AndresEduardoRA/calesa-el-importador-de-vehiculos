import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/lib/auth', () => ({ checkAdminOrOwner: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { SESSIONS_NOT_CLOSED_WARNING } from '../lib/block-warning'
import {
  setPublicProfile,
  setUserBlocked,
  updatePublicProfile,
} from './equipo-actions'

interface Target {
  role: 'advisor' | 'admin' | 'owner'
  is_public_profile: boolean
  handle: string | null
  public_whatsapp: string | null
}

interface DbError {
  code?: string
  message: string
}

/**
 * `profiles` falso: la lectura previa (`select().eq().maybeSingle()`) y el
 * UPDATE (`update(payload).eq().[eq()].select().maybeSingle()`). Registra los
 * payloads y los filtros del UPDATE.
 */
function fakeSupabase(opts: {
  target: Target | null
  updateRow?: { id: string } | null
  updateError?: DbError | null
}) {
  const updates: { payload: unknown; filters: [string, unknown][] }[] = []

  const from = vi.fn((table: string) => {
    if (table !== 'profiles') {
      throw new Error(`unexpected table ${table}`)
    }
    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: opts.target, error: null }),
        })),
      })),
      update: vi.fn((payload: unknown) => {
        const filters: [string, unknown][] = []
        updates.push({ payload, filters })
        const chain = {
          eq: vi.fn((col: string, val: unknown) => {
            filters.push([col, val])
            return chain
          }),
          select: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data:
                opts.updateRow === undefined ? { id: 'u1' } : opts.updateRow,
              error: opts.updateError ?? null,
            }),
          })),
        }
        return chain
      }),
    }
  })

  vi.mocked(createClient).mockResolvedValue({ from } as never)
  return { updates, from }
}

const ADVISOR: Target = {
  role: 'advisor',
  is_public_profile: false,
  handle: 'ana',
  public_whatsapp: null,
}

const VALID_INPUT = {
  handle: 'ana',
  title: 'Asesora',
  whatsapp: '+591 7123-4567',
  specialties: ['SUVs'],
  startedAt: '2021-03-01',
  sortOrder: '10',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(checkAdminOrOwner).mockResolvedValue(null)
})

describe('updatePublicProfile', () => {
  it('guarda el payload normalizado, sólo sobre asesores, y revalida el CRM', async () => {
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', VALID_INPUT)

    expect(res).toEqual({ ok: true })
    expect(updates).toHaveLength(1)
    expect(updates[0]!.payload).toEqual({
      handle: 'ana',
      public_title: 'Asesora',
      public_whatsapp: '+59171234567',
      // un solo número: el social sigue al público
      social_wa: '+59171234567',
      public_specialties: ['SUVs'],
      public_started_at: '2021-03-01',
      public_sort_order: 10,
    })
    expect(updates[0]!.filters).toEqual([
      ['id', 'u1'],
      ['role', 'advisor'],
    ])
    // la web se revalida por el trigger de la base, no desde acá
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/configuracion/equipo'],
    ])
  })

  it('vaciar el WhatsApp (asesor apagado) deja null también en social_wa', async () => {
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', {
      ...VALID_INPUT,
      whatsapp: '  ',
    })

    expect(res).toEqual({ ok: true })
    expect(updates[0]!.payload).toEqual(
      expect.objectContaining({ public_whatsapp: null, social_wa: null }),
    )
  })

  it('WhatsApp inválido: error en español y no toca la base', async () => {
    const { updates, from } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', {
      ...VALID_INPUT,
      whatsapp: '123',
    })

    expect(res.ok).toBeUndefined()
    expect(res.error).toContain('WhatsApp')
    expect(updates).toHaveLength(0)
    expect(from).not.toHaveBeenCalled()
  })

  it('valida en el servidor aunque el cliente mande cualquier cosa', async () => {
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', {
      handle: 'MAYÚSCULAS',
      title: 1,
      whatsapp: ['x'],
      specialties: null,
      startedAt: '2999-01-01',
      sortOrder: 'x',
    } as never)

    expect(res.error).toBeTruthy()
    expect(updates).toHaveLength(0)
  })

  it('handle duplicado (23505): mensaje claro, no el de Postgres', async () => {
    fakeSupabase({
      target: ADVISOR,
      updateRow: null,
      updateError: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "profiles_handle_key"',
      },
    })
    const res = await updatePublicProfile('u1', VALID_INPUT)

    expect(res.error).toBe(
      'Ese usuario (handle) ya lo usa otra persona. Probá con otro.',
    )
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each(['admin', 'owner'] as const)(
    'rol %s: se rechaza sin escribir',
    async (role) => {
      const { updates } = fakeSupabase({ target: { ...ADVISOR, role } })
      const res = await updatePublicProfile('u1', VALID_INPUT)

      expect(res.error).toContain('sólo para asesores')
      expect(updates).toHaveLength(0)
    },
  )

  it('la persona no existe', async () => {
    const { updates } = fakeSupabase({ target: null })
    const res = await updatePublicProfile('nadie', VALID_INPUT)

    expect(res.error).toBe('No se encontró a la persona.')
    expect(updates).toHaveLength(0)
  })

  it('usuario sin permiso: no lee ni escribe', async () => {
    vi.mocked(checkAdminOrOwner).mockResolvedValue('Sin permisos')
    const { updates, from } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', VALID_INPUT)

    expect(res).toEqual({ error: 'Sin permisos' })
    expect(from).not.toHaveBeenCalled()
    expect(updates).toHaveLength(0)
  })

  it('RLS devuelve cero filas (p. ej. admin sobre sí mismo): error de permiso', async () => {
    fakeSupabase({ target: ADVISOR, updateRow: null })
    const res = await updatePublicProfile('u1', VALID_INPUT)

    expect(res.error).toContain('no tenés permiso')
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('asesor con el perfil activo: no se le puede quitar el WhatsApp', async () => {
    const { updates } = fakeSupabase({
      target: { ...ADVISOR, is_public_profile: true },
    })
    const res = await updatePublicProfile('u1', {
      ...VALID_INPUT,
      whatsapp: '',
    })

    expect(res.error).toContain('sin el WhatsApp público')
    expect(updates).toHaveLength(0)
  })

  it('asesor apagado: sí se pueden vaciar handle y WhatsApp', async () => {
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await updatePublicProfile('u1', {
      ...VALID_INPUT,
      handle: '',
      whatsapp: '',
    })

    expect(res).toEqual({ ok: true })
    expect(updates[0]!.payload).toMatchObject({
      handle: null,
      public_whatsapp: null,
    })
  })
})

describe('setPublicProfile', () => {
  it('prender a un asesor sin WhatsApp: se rechaza y dice qué falta', async () => {
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await setPublicProfile('u1', true)

    expect(res.error).toContain('falta cargar el WhatsApp público')
    expect(updates).toHaveLength(0)
  })

  it('prender a un asesor sin handle ni WhatsApp: dice los dos', async () => {
    fakeSupabase({ target: { ...ADVISOR, handle: null } })
    const res = await setPublicProfile('u1', true)

    expect(res.error).toContain('el usuario (handle) y el WhatsApp público')
  })

  it('prender a un asesor completo: escribe', async () => {
    const { updates } = fakeSupabase({
      target: { ...ADVISOR, public_whatsapp: '+59171234567' },
    })
    const res = await setPublicProfile('u1', true)

    expect(res).toEqual({ ok: true })
    expect(updates[0]!.payload).toEqual({ is_public_profile: true })
  })

  it('prender a un admin (firma guías) no exige WhatsApp', async () => {
    fakeSupabase({ target: { ...ADVISOR, role: 'admin', handle: null } })
    const res = await setPublicProfile('u1', true)

    expect(res).toEqual({ ok: true })
  })

  it('apagar nunca se bloquea, aunque falten datos', async () => {
    const { updates, from } = fakeSupabase({
      target: { ...ADVISOR, is_public_profile: true, handle: null },
    })
    const res = await setPublicProfile('u1', false)

    expect(res).toEqual({ ok: true })
    expect(updates[0]!.payload).toEqual({ is_public_profile: false })
    // ni siquiera lee la fila: no hay nada que comprobar
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('usuario sin permiso: no escribe', async () => {
    vi.mocked(checkAdminOrOwner).mockResolvedValue('Sin permisos')
    const { updates } = fakeSupabase({ target: ADVISOR })
    const res = await setPublicProfile('u1', false)

    expect(res).toEqual({ error: 'Sin permisos' })
    expect(updates).toHaveLength(0)
  })
})

describe('setUserBlocked: el bloqueo no depende del cierre de sesiones', () => {
  function fakeRpc(result: { data: unknown; error: DbError | null }) {
    const rpc = vi.fn(async () => result)
    vi.mocked(createClient).mockResolvedValue({ rpc } as never)
    return rpc
  }

  beforeEach(() => {
    vi.mocked(revalidatePath).mockClear()
  })

  it('bloquear y la base cerró las sesiones (true): ok, sin aviso', async () => {
    const rpc = fakeRpc({ data: true, error: null })
    const res = await setUserBlocked('u1', true, 'baja')
    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('set_user_blocked', {
      p_user_id: 'u1',
      p_blocked: true,
      p_reason: 'baja',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
  })

  it('bloquear y la base NO pudo cerrar las sesiones (false): ok CON aviso para el dueño, y se revalida igual (quedó bloqueado)', async () => {
    fakeRpc({ data: false, error: null })
    const res = await setUserBlocked('u1', true, null)
    expect(res).toEqual({ ok: true, warning: SESSIONS_NOT_CLOSED_WARNING })
    expect(res.error).toBeUndefined()
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/equipo')
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion')
  })

  it('el aviso dice que quedó bloqueada y que no se cerraron las sesiones', () => {
    expect(SESSIONS_NOT_CLOSED_WARNING).toMatch(/quedó bloqueada/)
    expect(SESSIONS_NOT_CLOSED_WARNING).toMatch(
      /no se pudieron cerrar sus sesiones/,
    )
  })

  it('desbloquear (la base devuelve true): ok, sin aviso, sin motivo', async () => {
    const rpc = fakeRpc({ data: true, error: null })
    const res = await setUserBlocked('u1', false, null)
    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('set_user_blocked', {
      p_user_id: 'u1',
      p_blocked: false,
    })
  })

  it('un error de la base (permiso, usuario no encontrado) sigue siendo un error, sin revalidar', async () => {
    fakeRpc({ data: null, error: { message: 'Sin permisos' } })
    const res = await setUserBlocked('u1', true, null)
    expect(res).toEqual({ error: 'Sin permisos' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
