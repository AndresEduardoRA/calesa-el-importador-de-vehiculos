import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/parts-permissions', () => ({
  denyUnlessCanEditParts: vi.fn(),
}))

import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import { previewPartWaitLift } from './wait-lift-actions'

const PROJECT = '3f2b8c1e-1111-4222-8333-444455556666'
const ITEM = '3f2b8c1e-aaaa-4bbb-8ccc-ddddeeeeffff'

interface Result {
  data: unknown[] | null
  error: { code?: string; message: string } | null
}

function rpc(result: Result) {
  const fn = vi.fn((_name: string, _args: Record<string, unknown>) =>
    Promise.resolve(result),
  )
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

const ROW = {
  entity_kind: 'vehicle',
  entity_id: 'v1',
  entity_label: 'Hilux · 12345',
  state_name: 'Embarcado',
  wait_state_name: 'Instalado',
  total: 2,
  arrived: 0,
  pending: 2,
  label: 'Esperando: 0 de 2 repuestos llegaron a «Instalado».',
}

describe('previewPartWaitLift', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanEditParts).mockResolvedValue(null)
  })

  it('sin itemId pregunta qué destraba CERRAR el proyecto: no manda p_item_id', async () => {
    const fn = rpc({ data: [], error: null })
    const res = await previewPartWaitLift({ projectId: PROJECT })
    expect(res).toEqual({ lines: [] })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('part_wait_lift_preview', {
      p_project_id: PROJECT,
    })
  })

  it('con itemId pregunta qué destraba pasar a stock ESE repuesto', async () => {
    const fn = rpc({ data: [], error: null })
    await previewPartWaitLift({ projectId: PROJECT, itemId: ITEM })
    expect(fn).toHaveBeenCalledWith('part_wait_lift_preview', {
      p_project_id: PROJECT,
      p_item_id: ITEM,
    })
  })

  it('devuelve las filas como líneas (camelCase, números como número)', async () => {
    rpc({
      data: [ROW, { ...ROW, entity_kind: 'china_unit', entity_id: 'u1' }],
      error: null,
    })
    const res = await previewPartWaitLift({ projectId: PROJECT })
    expect(res).toEqual({
      lines: [
        {
          entityKind: 'vehicle',
          entityId: 'v1',
          entityLabel: 'Hilux · 12345',
          stateName: 'Embarcado',
          waitStateName: 'Instalado',
          total: 2,
          arrived: 0,
          pending: 2,
          label: ROW.label,
        },
        expect.objectContaining({ entityKind: 'china_unit', entityId: 'u1' }),
      ],
    })
  })

  it('una respuesta vacía (null) es «no destraba a nadie»', async () => {
    rpc({ data: null, error: null })
    expect(await previewPartWaitLift({ projectId: PROJECT })).toEqual({
      lines: [],
    })
  })

  it('devuelve el mensaje de la RPC si falla', async () => {
    rpc({
      data: null,
      error: {
        code: '42501',
        message: 'No tenés permiso para ver los proyectos de repuestos.',
      },
    })
    expect(await previewPartWaitLift({ projectId: PROJECT })).toEqual({
      error: 'No tenés permiso para ver los proyectos de repuestos.',
    })
  })

  it('el candado de afuera es el de editar repuestos: sin permiso no viaja a la base', async () => {
    const fn = rpc({ data: [], error: null })
    vi.mocked(denyUnlessCanEditParts).mockResolvedValue(
      'No tenés permiso para editar repuestos.',
    )
    expect(await previewPartWaitLift({ projectId: PROJECT })).toEqual({
      error: 'No tenés permiso para editar repuestos.',
    })
    expect(fn).not.toHaveBeenCalled()
  })

  it('un id de proyecto que no es uuid se rechaza sin llamar a la base', async () => {
    const fn = rpc({ data: [], error: null })
    expect(await previewPartWaitLift({ projectId: 'no-es-uuid' })).toEqual({
      error: 'El proyecto no es válido. Recargá la página.',
    })
    expect(fn).not.toHaveBeenCalled()
  })

  it('un id de repuesto que no es uuid se rechaza sin llamar a la base', async () => {
    const fn = rpc({ data: [], error: null })
    expect(
      await previewPartWaitLift({ projectId: PROJECT, itemId: 'x' }),
    ).toEqual({ error: 'El repuesto no es válido. Recargá la página.' })
    expect(fn).not.toHaveBeenCalled()
  })
})
