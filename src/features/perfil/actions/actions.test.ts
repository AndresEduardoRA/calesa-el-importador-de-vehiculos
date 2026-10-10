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
import {
  PUBLIC_WHATSAPP_MESSAGE,
  saveBlockReason,
} from '@/features/configuracion/lib/public-profile'
import { updateProfile, updateSocial } from './actions'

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

interface CurrentProfile {
  role: 'advisor' | 'admin' | 'owner'
  handle: string | null
  is_public_profile: boolean
}

/**
 * Cliente falso: el `UPDATE`, la lectura previa (el avatar guardado, o `current`
 * —rol, handle y estado público— en `updateSocial`) y el `remove` de Storage.
 */
function supabase({
  updateError = null,
  storedAvatar = null,
  current,
  readError = null,
}: {
  updateError?: { code?: string; message: string } | null
  storedAvatar?: string | null
  current?: CurrentProfile
  readError?: { code?: string; message: string } | null
} = {}) {
  const update = vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: updateError }),
  })
  const select = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({
        data: readError ? null : (current ?? { avatar_url: storedAvatar }),
        error: readError,
      }),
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

/** El FormData de «Redes y contacto»: sólo lo que tipea la persona. */
function socialForm(fields: Record<string, string> = {}) {
  const fd = new FormData()
  const base = {
    website: 'tusitio.com',
    social_fb: 'miguel.torrez',
    social_ig: '',
    social_x: '',
    social_wa: '+591 7123 4567',
    social_yt: '',
    social_tiktok: '',
    ...fields,
  }
  for (const [key, value] of Object.entries(base)) {
    fd.set(key, value)
  }
  return fd
}

const ADVISOR_OFF: CurrentProfile = {
  role: 'advisor',
  handle: 'miguel-torrez',
  is_public_profile: false,
}

describe('updateSocial — un solo número de WhatsApp', () => {
  it('normaliza y escribe el mismo valor en public_whatsapp y social_wa', async () => {
    const { update } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(socialForm())
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({
      website: 'tusitio.com',
      social_fb: 'miguel.torrez',
      social_ig: null,
      social_x: null,
      social_wa: '+59171234567',
      public_whatsapp: '+59171234567',
      social_yt: null,
      social_tiktok: null,
    })
    expect(revalidatePath).toHaveBeenCalledWith('/perfil')
  })

  it('limpia guiones y paréntesis también', async () => {
    const { update } = supabase({ current: ADVISOR_OFF })
    await updateSocial(socialForm({ social_wa: '(+591) 7123-4567' }))
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        social_wa: '+59171234567',
        public_whatsapp: '+59171234567',
      }),
    )
  })

  it('vacío o sólo espacios: null en las dos columnas', async () => {
    const { update } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(socialForm({ social_wa: '   ' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ social_wa: null, public_whatsapp: null }),
    )
  })

  it('un número que no es válido se rechaza en español, sin leer ni escribir', async () => {
    const { update, select } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(socialForm({ social_wa: '1234' }))
    expect(result).toEqual({ error: PUBLIC_WHATSAPP_MESSAGE })
    expect(select).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('una letra no se «arregla»: se rechaza', async () => {
    const { update } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(
      socialForm({ social_wa: '+591 7123 45ab' }),
    )
    expect(result).toEqual({ error: PUBLIC_WHATSAPP_MESSAGE })
    expect(update).not.toHaveBeenCalled()
  })
})

describe('updateSocial — asesor con el perfil público activo', () => {
  const ADVISOR_ON: CurrentProfile = { ...ADVISOR_OFF, is_public_profile: true }

  it('no puede dejar el WhatsApp vacío: el mismo mensaje que Equipo, sin escribir', async () => {
    const { update } = supabase({ current: ADVISOR_ON })
    const result = await updateSocial(socialForm({ social_wa: '' }))
    const expected = saveBlockReason(ADVISOR_ON, {
      handle: 'miguel-torrez',
      public_whatsapp: null,
    })
    expect(expected).toContain('no se puede dejar sin el WhatsApp público')
    expect(result).toEqual({ error: expected })
    expect(update).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('puede cambiarlo por otro número', async () => {
    const { update } = supabase({ current: ADVISOR_ON })
    const result = await updateSocial(socialForm({ social_wa: '+59171112222' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ public_whatsapp: '+59171112222' }),
    )
  })

  it('un admin con el perfil público activo (firma guías) sí puede vaciarlo', async () => {
    const { update } = supabase({
      current: {
        role: 'admin',
        handle: 'laura-quispe',
        is_public_profile: true,
      },
    })
    const result = await updateSocial(socialForm({ social_wa: '' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ social_wa: null, public_whatsapp: null }),
    )
  })

  it('asesor con el perfil apagado: puede vaciarlo', async () => {
    const { update } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(socialForm({ social_wa: '' }))
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalled()
  })
})

describe('updateSocial — errores de la base, nunca el texto de Postgres', () => {
  it('profiles_public_whatsapp_chk (23514) sale como el mensaje de formato', async () => {
    supabase({
      current: ADVISOR_OFF,
      updateError: {
        code: '23514',
        message:
          'new row for relation "profiles" violates check constraint "profiles_public_whatsapp_chk"',
      },
    })
    const result = await updateSocial(socialForm())
    expect(result).toEqual({ error: PUBLIC_WHATSAPP_MESSAGE })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('cualquier otro rechazo sale genérico y el original queda en el log', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const raw = {
      code: '42501',
      message:
        'new row violates row-level security policy for table "profiles"',
    }
    supabase({ current: ADVISOR_OFF, updateError: raw })
    const result = await updateSocial(socialForm())
    expect(result).toEqual({
      error: 'No se pudo guardar el perfil. Probá de nuevo.',
    })
    expect(logged).toHaveBeenCalledWith('updateSocial:', raw)
  })

  it('si no se puede leer el perfil actual, no escribe y no filtra el texto', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { update } = supabase({
      readError: {
        code: 'PGRST116',
        message: 'JSON object requested, multiple (or no) rows returned',
      },
    })
    const result = await updateSocial(socialForm())
    expect(result).toEqual({
      error: 'No se pudo guardar el perfil. Probá de nuevo.',
    })
    expect(update).not.toHaveBeenCalled()
    expect(logged).toHaveBeenCalled()
  })

  it('sin sesión no lee ni escribe', async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null)
    const { update, select } = supabase({ current: ADVISOR_OFF })
    const result = await updateSocial(socialForm())
    expect(result).toEqual({ error: 'No autenticado' })
    expect(select).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})
