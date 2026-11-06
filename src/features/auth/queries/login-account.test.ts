import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

import { createAdminClient } from '@/lib/supabase/admin'
import { profileExistsByEmail } from './login-account'

/** `from('profiles').select('id').eq('email', x).maybeSingle()` con una respuesta. */
function admin(res: {
  data: unknown
  error: { code?: string; message: string } | null
}) {
  const maybeSingle = vi.fn(async () => res)
  const eq = vi.fn(() => ({ maybeSingle }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  vi.mocked(createAdminClient).mockReturnValue({ from } as never)
  return { from, select, eq, maybeSingle }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('profileExistsByEmail', () => {
  it('busca por igualdad sobre profiles.email (UNIQUE: una fila como mucho)', async () => {
    const a = admin({ data: { id: 'u1' }, error: null })
    expect(await profileExistsByEmail('ana@example.com')).toBe(true)
    expect(a.from).toHaveBeenCalledWith('profiles')
    expect(a.select).toHaveBeenCalledWith('id')
    expect(a.eq).toHaveBeenCalledWith('email', 'ana@example.com')
  })

  it('sin fila no hay cuenta (inexistente, invitación pendiente o revocada: ninguna tiene perfil)', async () => {
    admin({ data: null, error: null })
    expect(await profileExistsByEmail('nadie@example.com')).toBe(false)
  })

  it('un error de lectura NO se toma por «no hay cuenta»: devuelve null y lo registra', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    admin({ data: null, error: { code: 'PGRST301', message: 'boom' } })
    expect(await profileExistsByEmail('ana@example.com')).toBeNull()
    expect(log).toHaveBeenCalled()
  })
})
