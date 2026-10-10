import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/claims', () => ({ getSessionUser: vi.fn() }))

import { revalidatePath } from 'next/cache'
import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import {
  HANDLE_CHARS_MESSAGE,
  HANDLE_FORMAT_MESSAGE,
  HANDLE_TAKEN_MESSAGE,
} from '@/features/perfil/lib/handle'
import { updateProfile } from './actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const USER_ID = '00000000-0000-0000-0000-000000000003'
const SUPABASE_URL = 'http://127.0.0.1:54341'
const OWN_AVATAR = `${SUPABASE_URL}/storage/v1/object/public/avatars/${USER_ID}/avatar?v=1`

/** El FormData de «Datos personales» sin tocar la foto: no trae `avatar_url`. */
function form(fields: Record<string, string> = {}) {
  const fd = new FormData()
  const base = {
    full_name: 'Miguel Torrez',
    handle: 'miguel-torrez',
    phone: '+59170034567',
    address: 'La Paz',
    bio: 'Asesor',
    ...fields,
  }
  for (const [key, value] of Object.entries(base)) {
    fd.set(key, value)
  }
  return fd
}

/** Cliente falso: el `UPDATE`, la lectura previa del avatar y el `remove` de Storage. */
function supabase({
  updateError = null,
  storedAvatar = null,
}: {
  updateError?: { code?: string; message: string } | null
  storedAvatar?: string | null
} = {}) {
  const update = vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: updateError }),
  })
  const select = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      single: vi
        .fn()
        .mockResolvedValue({ data: { avatar_url: storedAvatar }, error: null }),
    }),
  })
  const remove = vi.fn().mockResolvedValue({ data: [], error: null })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    from: vi.fn().mockReturnValue({ update, select }),
    storage: { from: vi.fn().mockReturnValue({ remove }) },
  } as unknown as FakeSupabase)
  return { update, select, remove }
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL)
  vi.mocked(getSessionUser).mockResolvedValue({ id: USER_ID })
  vi.mocked(revalidatePath).mockClear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('updateProfile — avatar_url sólo cuando viene en el FormData', () => {
  it('sin avatar_url guarda el resto y no toca la foto, sea de quien sea la guardada', async () => {
    const { update, select, remove } = supabase({
      storedAvatar: 'https://picsum.photos/seed/miguel/200/200',
    })
    const result = await updateProfile(form({ full_name: 'Miguel T.' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({
      full_name: 'Miguel T.',
      phone: '+59170034567',
      handle: 'miguel-torrez',
      bio: 'Asesor',
      address: 'La Paz',
    })
    expect(select).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith('/perfil')
  })

  it('con una foto nueva del bucket propio la escribe', async () => {
    const { update, remove } = supabase()
    const result = await updateProfile(form({ avatar_url: OWN_AVATAR }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ avatar_url: OWN_AVATAR }),
    )
    expect(remove).not.toHaveBeenCalled()
  })

  it('rechaza un avatar_url que no es del bucket propio, sin escribir', async () => {
    const { update } = supabase()
    const result = await updateProfile(
      form({ avatar_url: 'https://picsum.photos/seed/miguel/200/200' }),
    )
    expect(result).toEqual({ error: 'avatar_url inválido' })
    expect(update).not.toHaveBeenCalled()
  })

  it('al quitar la foto escribe null y borra el archivo si había una', async () => {
    const { update, remove } = supabase({ storedAvatar: OWN_AVATAR })
    const result = await updateProfile(form({ avatar_url: '' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ avatar_url: null }),
    )
    expect(remove).toHaveBeenCalledWith([`${USER_ID}/avatar`])
  })

  it('al quitar la foto sin que hubiera una no llama a Storage', async () => {
    const { update, remove } = supabase({ storedAvatar: null })
    const result = await updateProfile(form({ avatar_url: '' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ avatar_url: null }),
    )
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('updateProfile — handle', () => {
  it('rechaza caracteres no permitidos sin tocar la base', async () => {
    const { update } = supabase()
    const result = await updateProfile(form({ handle: 'AB' }))
    expect(result).toEqual({ error: HANDLE_CHARS_MESSAGE })
    expect(update).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('rechaza un handle de menos de 3 caracteres sin tocar la base', async () => {
    const { update } = supabase()
    const result = await updateProfile(form({ handle: 'ab' }))
    expect(result).toEqual({
      error: 'El usuario debe tener entre 3 y 50 caracteres',
    })
    expect(update).not.toHaveBeenCalled()
  })

  it('un handle vacío se guarda como null', async () => {
    const { update } = supabase()
    const result = await updateProfile(form({ handle: '   ' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ handle: null }),
    )
  })
})

describe('updateProfile — errores de la base, nunca el texto de Postgres', () => {
  it('handle repetido (profiles_handle_key, 23505)', async () => {
    supabase({
      updateError: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "profiles_handle_key"',
      },
    })
    const result = await updateProfile(form({ handle: 'laura-quispe' }))
    expect(result).toEqual({ error: HANDLE_TAKEN_MESSAGE })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('formato rechazado por el CHECK (handle_format, 23514)', async () => {
    supabase({
      updateError: {
        code: '23514',
        message:
          'new row for relation "profiles" violates check constraint "handle_format"',
      },
    })
    const result = await updateProfile(form())
    expect(result).toEqual({ error: HANDLE_FORMAT_MESSAGE })
  })

  it('cualquier otro rechazo sale genérico y el original queda en el log', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const raw = {
      code: '42501',
      message:
        'new row violates row-level security policy for table "profiles"',
    }
    supabase({ updateError: raw })
    const result = await updateProfile(form())
    expect(result).toEqual({
      error: 'No se pudo guardar el perfil. Probá de nuevo.',
    })
    expect(logged).toHaveBeenCalledWith('updateProfile:', raw)
  })

  it('un 23505 de otra restricción tampoco deja pasar el texto crudo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    supabase({
      updateError: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "profiles_email_key"',
      },
    })
    const result = await updateProfile(form())
    expect(result).toEqual({
      error: 'No se pudo guardar el perfil. Probá de nuevo.',
    })
  })
})

describe('updateProfile — sesión', () => {
  it('sin sesión no escribe', async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null)
    const { update } = supabase()
    const result = await updateProfile(form())
    expect(result).toEqual({ error: 'No autenticado' })
    expect(update).not.toHaveBeenCalled()
  })
})
