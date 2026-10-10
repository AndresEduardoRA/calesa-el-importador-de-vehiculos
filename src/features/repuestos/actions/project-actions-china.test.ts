import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/parts-permissions', () => ({
  denyUnlessCanWritePartsProject: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('@/features/china/queries/unit-for-project', () => ({
  getUnitForProject: vi.fn(),
}))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getUnitForProject } from '@/features/china/queries/unit-for-project'
import { denyUnlessCanWritePartsProject } from '../queries/parts-permissions'
import { createPartProject } from './project-actions'

/**
 * C6 (docs/flujos-por-origen.md §3.1): el alta de un proyecto de repuestos vinculado a una unidad
 * China. Hermano del alta de siempre (vehículo del inventario o externo), que no cambia.
 */

const UNIT = '3f2b8c1e-1111-4222-8333-444455556666'
const VEHICLE = '3f2b8c1e-2222-4222-8333-444455556666'

interface InsertResult {
  data: { id: string } | null
  error: { code?: string; message: string } | null
}

function db(result: InsertResult) {
  const insert = vi.fn((_row: Record<string, unknown>) => ({
    select: () => ({ single: () => Promise.resolve(result) }),
  }))
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getClaims: () =>
        Promise.resolve({ data: { claims: { sub: 'u1' } }, error: null }),
    },
    from: () => ({ insert }),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return insert
}

const base = {
  vehicleId: null,
  externalLabel: '',
  externalVin: '',
  clientName: ' Ana Pérez ',
  clientPhone: '',
  leadId: null,
}

describe('createPartProject — una unidad China', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanWritePartsProject).mockResolvedValue(null)
    vi.mocked(getUnitForProject).mockResolvedValue({
      id: UNIT,
      label: 'Changan CS55 2025 · Unidad 2 de 3',
      vin: ' LVVDB12B4PD000001 ',
      clientName: 'Ana Pérez',
      clientPhone: null,
    })
  })

  it('copia la foto de la unidad (rótulo con su lugar en la venta y VIN), vincula china_unit_id y no toca vehicle_id', async () => {
    const insert = db({ data: { id: 'p1' }, error: null })
    const res = await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(res).toEqual({ ok: true, id: 'p1' })
    expect(insert).toHaveBeenCalledWith({
      vehicle_id: null,
      china_unit_id: UNIT,
      vehicle_label: 'Changan CS55 2025 · Unidad 2 de 3',
      vin: 'LVVDB12B4PD000001',
      lead_id: null,
      client_name: 'Ana Pérez',
      client_phone: null,
      created_by: 'u1',
      updated_by: 'u1',
    })
  })

  it('revalida la hoja y la ficha de la unidad (la tarjeta «Repuestos»)', async () => {
    db({ data: { id: 'p1' }, error: null })
    await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(revalidatePath).toHaveBeenCalledWith('/repuestos')
    expect(revalidatePath).toHaveBeenCalledWith(`/china/unidades/${UNIT}`)
  })

  it('una unidad que no existe o que no se ve da el mismo mensaje, sin insertar nada', async () => {
    vi.mocked(getUnitForProject).mockResolvedValue(null)
    const insert = db({ data: { id: 'p1' }, error: null })
    const res = await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(res).toEqual({
      error: 'No encontramos esa unidad: no existe o no tenés acceso a ella.',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it('un vehículo Y una unidad: se rechaza antes de leer nada (son excluyentes)', async () => {
    const insert = db({ data: { id: 'p1' }, error: null })
    const res = await createPartProject({
      ...base,
      vehicleId: VEHICLE,
      chinaUnitId: UNIT,
    })
    expect(res).toEqual({
      error:
        'Un proyecto se vincula a un vehículo o a una unidad, no a los dos.',
    })
    expect(getUnitForProject).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('un id que no es uuid se rechaza', async () => {
    const res = await createPartProject({
      ...base,
      chinaUnitId: 'no-es-un-uuid',
    })
    expect(res).toEqual({
      error: 'La selección no es válida. Recargá la página.',
    })
  })

  it('«ya tiene un proyecto» —del trigger o del índice único— llega legible', async () => {
    db({
      data: null,
      error: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "part_projects_china_unit_id_key"',
      },
    })
    const res = await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(res).toEqual({
      error:
        'Esa unidad ya tiene un proyecto de repuestos. Cada unidad tiene uno solo: abrí el que existe en vez de crear otro.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('el rechazo de la base por no ver la unidad (42501) llega tal cual', async () => {
    db({
      data: null,
      error: {
        code: '42501',
        message:
          'No podés vincular esa unidad: no existe o no tenés acceso a ella.',
      },
    })
    const res = await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(res).toEqual({
      error:
        'No podés vincular esa unidad: no existe o no tenés acceso a ella.',
    })
  })

  it('sin permiso para escribir proyectos no lee ni inserta', async () => {
    vi.mocked(denyUnlessCanWritePartsProject).mockResolvedValue('Sin permiso')
    const res = await createPartProject({ ...base, chinaUnitId: UNIT })
    expect(res).toEqual({ error: 'Sin permiso' })
    expect(getUnitForProject).not.toHaveBeenCalled()
  })

  it('sin chinaUnitId el alta es la de siempre: china_unit_id va en null', async () => {
    const insert = db({ data: { id: 'p1' }, error: null })
    await createPartProject({
      ...base,
      externalLabel: 'Hilux 2019',
      externalVin: '',
    })
    expect(insert.mock.calls[0]?.[0]).toMatchObject({
      vehicle_id: null,
      china_unit_id: null,
      vehicle_label: 'Hilux 2019',
    })
    expect(revalidatePath).not.toHaveBeenCalledWith(
      expect.stringContaining('/china/'),
    )
  })
})
