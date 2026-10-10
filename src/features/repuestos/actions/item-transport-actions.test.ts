import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/parts-permissions', () => ({
  denyUnlessCanEditParts: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('../queries/part-states', () => ({ getPartStates: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import {
  setPartItemTransportFollows,
  updatePartItemField,
} from './item-edit-actions'

const ITEM = '3f2b8c1e-1111-4222-8333-444455556666'

interface Result {
  data: { id: string }[] | null
  error: { code?: string; message: string } | null
}

function db(result: Result) {
  const update = vi.fn((_payload: Record<string, unknown>) => ({
    eq: () => ({ select: () => Promise.resolve(result) }),
  }))
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getClaims: () =>
        Promise.resolve({ data: { claims: { sub: 'u1' } }, error: null }),
    },
    from: () => ({ update }),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return update
}

describe('setPartItemTransportFollows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanEditParts).mockResolvedValue(null)
  })

  it('escribe SÓLO transport_follows (más quién), y revalida la hoja', async () => {
    const update = db({ data: [{ id: ITEM }], error: null })
    const res = await setPartItemTransportFollows({
      itemId: ITEM,
      follows: 'vehicle',
    })
    expect(res).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith({
      transport_follows: 'vehicle',
      updated_by: 'u1',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/repuestos')
  })

  it('separarlo también es sólo la columna: la copia del transporte la hace la base', async () => {
    const update = db({ data: [{ id: ITEM }], error: null })
    await setPartItemTransportFollows({ itemId: ITEM, follows: 'own' })
    expect(update.mock.calls[0]?.[0]).toEqual({
      transport_follows: 'own',
      updated_by: 'u1',
    })
  })

  it('el mensaje de la base (un proyecto sin vehículo) llega tal cual, sin revalidar', async () => {
    db({
      data: null,
      error: {
        code: '23514',
        message: 'Este proyecto no tiene vehículo con el que viajar.',
      },
    })
    const res = await setPartItemTransportFollows({
      itemId: ITEM,
      follows: 'vehicle',
    })
    expect(res).toEqual({
      error: 'Este proyecto no tiene vehículo con el que viajar.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un repuesto que no se ve (0 filas) no se dice «guardado»', async () => {
    db({ data: [], error: null })
    const res = await setPartItemTransportFollows({
      itemId: ITEM,
      follows: 'vehicle',
    })
    expect(res.error).toContain('No se guardó')
  })

  it('sin permiso para editar no llama a la base; un id o un valor inválido tampoco', async () => {
    const update = db({ data: [{ id: ITEM }], error: null })
    vi.mocked(denyUnlessCanEditParts).mockResolvedValueOnce('No tenés permiso.')
    expect(
      await setPartItemTransportFollows({ itemId: ITEM, follows: 'own' }),
    ).toEqual({ error: 'No tenés permiso.' })
    expect(
      (await setPartItemTransportFollows({ itemId: 'no-uuid', follows: 'own' }))
        .error,
    ).toBeDefined()
    expect(
      (
        await setPartItemTransportFollows({
          itemId: ITEM,
          follows: 'china' as 'own',
        })
      ).error,
    ).toBeDefined()
    expect(update).not.toHaveBeenCalled()
  })
})

describe('updatePartItemField: un repuesto que viaja con su vehículo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanEditParts).mockResolvedValue(null)
  })

  const CHECK = {
    code: '23514',
    message:
      'new row for relation "part_items" violates check constraint "part_items_transport_follows_empty_chk"',
  }

  it.each([
    'container',
    'eta',
    'carrier',
    'originPort',
    'destinationPort',
    'departedAt',
  ])(
    'editar %s da el mensaje de «viaja con su vehículo», no el del CHECK',
    async (field) => {
      db({ data: null, error: CHECK })
      const value =
        field === 'eta' || field === 'departedAt'
          ? '2030-01-01'
          : field === 'container'
            ? 'X'
            : ITEM
      const res = await updatePartItemField({ itemId: ITEM, field, value })
      expect(res.error).toContain('viaja con su vehículo')
      expect(res.error).not.toContain('part_items_transport')
    },
  )

  it('un campo que no es de transporte con otro error de CHECK no se disfraza', async () => {
    db({ data: null, error: { code: '23514', message: 'otro check' } })
    const res = await updatePartItemField({
      itemId: ITEM,
      field: 'description',
      value: 'Faro',
    })
    expect(res.error).toBe('otro check')
  })
})
