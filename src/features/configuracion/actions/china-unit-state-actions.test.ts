import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/state-config-permissions', () => ({
  denyUnlessCanConfigChinaStates: vi.fn(() => Promise.resolve(null)),
  denyUnlessCanConfigPartStates: vi.fn(() => Promise.resolve(null)),
}))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanConfigChinaStates } from '@/features/configuracion/queries/state-config-permissions'
import { addPartStateWait } from './part-state-actions'
import {
  addChinaUnitStateWait,
  updateChinaUnitState,
} from './china-unit-state-actions'

/**
 * La pestaña China de `/configuracion/flujos` (C1, C6): la espera a una fase de Repuestos
 * (`add_china_unit_state_wait`, gemela de `addPartStateWait`) y la fase de llegada de la unidad
 * (`counts_as_parts_arrival` en el patch de `update_china_unit_state`).
 */

function rpc(result: { error: { code?: string; message: string } | null }) {
  const fn = vi.fn((..._args: unknown[]) =>
    Promise.resolve({ data: null, ...result }),
  )
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

describe('addChinaUnitStateWait', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanConfigChinaStates).mockResolvedValue(null)
  })

  it('llama a add_china_unit_state_wait con la fase que espera y la esperada, en «solo avisa», y revalida la pantalla y el layout', async () => {
    const fn = rpc({ error: null })
    const res = await addChinaUnitStateWait('c-embarcada', 'p-instalado')
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('add_china_unit_state_wait', {
      p_state_id: 'c-embarcada',
      p_wait_state_id: 'p-instalado',
      p_is_blocking: false,
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/flujos')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('es la gemela de addPartStateWait: la misma llamada con la misma forma, cambia la RPC', async () => {
    const fn = rpc({ error: null })
    await addPartStateWait('p-listo', 'c-embarcada')
    await addChinaUnitStateWait('c-embarcada', 'p-instalado')
    expect(fn.mock.calls.map(([name]) => name)).toEqual([
      'add_part_state_wait',
      'add_china_unit_state_wait',
    ])
    expect(Object.keys(fn.mock.calls[0]?.[1] as object)).toEqual(
      Object.keys(fn.mock.calls[1]?.[1] as object),
    )
  })

  it('sin la clave de China no llama a la base ni revalida, y dice por qué', async () => {
    vi.mocked(denyUnlessCanConfigChinaStates).mockResolvedValue(
      'No tenés permiso para configurar el flujo China.',
    )
    const fn = rpc({ error: null })
    const res = await addChinaUnitStateWait('c1', 'p1')
    expect(res).toEqual({
      error: 'No tenés permiso para configurar el flujo China.',
    })
    expect(fn).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ['23503', 'La fase p-fantasma del flujo Repuestos no existe.'],
    ['23505', '«Instalado» de Repuestos ya es una espera de «Embarcada».'],
    [
      '42501',
      'No tenés permiso para configurar los requisitos de una fase de China.',
    ],
  ])(
    'el rechazo de la base (%s) llega tal cual, sin revalidar',
    async (code, message) => {
      rpc({ error: { code, message } })
      const res = await addChinaUnitStateWait('c1', 'p-fantasma')
      expect(res).toEqual({ error: message })
      expect(revalidatePath).not.toHaveBeenCalled()
    },
  )
})

describe('updateChinaUnitState: la fase de llegada', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanConfigChinaStates).mockResolvedValue(null)
  })

  it('deja pasar counts_as_parts_arrival al patch (la RPC desmarca la anterior) con el updated_at leído, y revalida', async () => {
    const fn = rpc({ error: null })
    const res = await updateChinaUnitState(
      'c-embarcada',
      { counts_as_parts_arrival: true },
      '2026-10-04T00:00:00Z',
    )
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('update_china_unit_state', {
      p_id: 'c-embarcada',
      p_patch: { counts_as_parts_arrival: true },
      p_expected_updated_at: '2026-10-04T00:00:00Z',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/flujos')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('desmarcar es el mismo patch con false', async () => {
    const fn = rpc({ error: null })
    await updateChinaUnitState('c-embarcada', {
      counts_as_parts_arrival: false,
    })
    expect(fn).toHaveBeenCalledWith('update_china_unit_state', {
      p_id: 'c-embarcada',
      p_patch: { counts_as_parts_arrival: false },
    })
  })

  it('un conflicto de edición (PT409) se marca para ofrecer «Recargar»', async () => {
    rpc({
      error: {
        code: 'PT409',
        message: 'La fase «Embarcada» cambió en otra pestaña.',
      },
    })
    const res = await updateChinaUnitState(
      'c-embarcada',
      { counts_as_parts_arrival: true },
      '2026-10-04T00:00:00Z',
    )
    expect(res).toMatchObject({
      error: 'La fase «Embarcada» cambió en otra pestaña.',
      conflict: true,
    })
  })
})
