import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { deleteCategoria, updateCategoria } from './categoria-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

function form(fields: Record<string, string>) {
  const formData = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value)
  }
  return formData
}

/** `from('contact_categories').update(...).eq('id', …)` con el resultado dado. */
function updating(error: { code?: string; message: string } | null) {
  const eq = vi.fn().mockResolvedValue({ error })
  const update = vi.fn().mockReturnValue({ eq })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    from: vi.fn().mockReturnValue({ update }),
  } as unknown as FakeSupabase)
  return { update }
}

/** Lectura previa de `deleteCategoria` + el `DELETE` posterior. */
function deleting(
  row: { name: string; purpose_key: string | null } | null,
  deleteError: { message: string } | null = null,
) {
  const deleteEq = vi.fn().mockResolvedValue({ error: deleteError })
  const del = vi.fn().mockReturnValue({ eq: deleteEq })
  const select = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
    }),
  })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    from: vi.fn().mockReturnValue({ select, delete: del }),
  } as unknown as FakeSupabase)
  return { del }
}

describe('updateCategoria', () => {
  it('rechaza un nombre vacío sin tocar la base', async () => {
    const { update } = updating(null)
    const result = await updateCategoria('c1', form({ name: '   ' }))
    expect(result).toEqual({ error: 'El nombre es obligatorio' })
    expect(update).not.toHaveBeenCalled()
  })

  it('rechaza un orden que no es entero', async () => {
    const { update } = updating(null)
    const result = await updateCategoria(
      'c1',
      form({ name: 'Naviera', sort_order: '1.5' }),
    )
    expect(result).toEqual({ error: 'El orden debe ser un número entero' })
    expect(update).not.toHaveBeenCalled()
  })

  it('no toca el orden cuando viene vacío', async () => {
    const { update } = updating(null)
    const result = await updateCategoria(
      'c1',
      form({ name: ' Naviera ', description: '', sort_order: '' }),
    )
    expect(result).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({
      name: 'Naviera',
      description: null,
    })
  })

  it('guarda el orden cuando viene', async () => {
    const { update } = updating(null)
    await updateCategoria('c1', form({ name: 'Naviera', sort_order: '30' }))
    expect(update).toHaveBeenCalledWith({
      name: 'Naviera',
      description: null,
      sort_order: 30,
    })
  })

  it('traduce el nombre repetido (23505)', async () => {
    updating({ code: '23505', message: 'duplicate key' })
    const result = await updateCategoria('c1', form({ name: 'Taller' }))
    expect(result).toEqual({ error: 'Ya existe una categoría con ese nombre.' })
  })
})

describe('deleteCategoria', () => {
  it('no borra una categoría marcada «Se usa como»', async () => {
    const { del } = deleting({ name: 'Navieras', purpose_key: 'naviera' })
    const result = await deleteCategoria('c1')
    expect(result.error).toMatch(/No se puede eliminar «Navieras»/)
    expect(del).not.toHaveBeenCalled()
  })

  it('borra una categoría sin propósito', async () => {
    const { del } = deleting({ name: 'Grúa', purpose_key: null })
    const result = await deleteCategoria('c1')
    expect(result).toEqual({ ok: true })
    expect(del).toHaveBeenCalledTimes(1)
  })

  it('avisa si la categoría ya no existe', async () => {
    const { del } = deleting(null)
    const result = await deleteCategoria('c1')
    expect(result).toEqual({ error: 'La categoría ya no existe.' })
    expect(del).not.toHaveBeenCalled()
  })

  it('devuelve el error de la base si el DELETE falla', async () => {
    deleting({ name: 'Grúa', purpose_key: null }, { message: 'boom' })
    const result = await deleteCategoria('c1')
    expect(result).toEqual({ error: 'boom' })
  })
})
