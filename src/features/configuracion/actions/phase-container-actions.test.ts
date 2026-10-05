import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/state-config-permissions', () => ({
  denyUnlessCanConfigStates: vi.fn(),
  denyUnlessCanConfigChinaStates: vi.fn(),
  denyUnlessCanConfigPartStates: vi.fn(),
}))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  denyUnlessCanConfigChinaStates,
  denyUnlessCanConfigPartStates,
  denyUnlessCanConfigStates,
} from '@/features/configuracion/queries/state-config-permissions'
import { setPhaseContainerWindow } from './phase-container-actions'

const STATE = '11111111-1111-4111-8111-111111111111'

function rpc(result: { error: { code?: string; message: string } | null }) {
  const fn = vi.fn(() => Promise.resolve({ data: null, ...result }))
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

describe('setPhaseContainerWindow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(denyUnlessCanConfigStates).mockResolvedValue(null)
    vi.mocked(denyUnlessCanConfigChinaStates).mockResolvedValue(null)
    vi.mocked(denyUnlessCanConfigPartStates).mockResolvedValue(null)
  })

  it('llama a set_phase_container_window con el flujo, la fase y el updated_at leído, y revalida la pantalla y el layout', async () => {
    const fn = rpc({ error: null })
    const res = await setPhaseContainerWindow(
      'usa',
      STATE,
      false,
      '2026-10-05T00:00:00Z',
    )
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('set_phase_container_window', {
      p_flow: 'usa',
      p_state_id: STATE,
      p_allows: false,
      p_expected_updated_at: '2026-10-05T00:00:00Z',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/flujos')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('sin updated_at no manda el control de edición', async () => {
    const fn = rpc({ error: null })
    await setPhaseContainerWindow('china', STATE, true)
    expect(fn).toHaveBeenCalledWith('set_phase_container_window', {
      p_flow: 'china',
      p_state_id: STATE,
      p_allows: true,
    })
  })

  it('el flujo de Repuestos viaja como «parts»', async () => {
    const fn = rpc({ error: null })
    await setPhaseContainerWindow('parts', STATE, true, null)
    expect(fn).toHaveBeenCalledWith('set_phase_container_window', {
      p_flow: 'parts',
      p_state_id: STATE,
      p_allows: true,
    })
  })

  it('el candado de afuera es el de configurar ESE flujo: sin permiso no viaja a la base ni revalida', async () => {
    const fn = rpc({ error: null })
    vi.mocked(denyUnlessCanConfigChinaStates).mockResolvedValue(
      'No tenés permiso para configurar el flujo China.',
    )
    const res = await setPhaseContainerWindow('china', STATE, false)
    expect(res).toEqual({
      error: 'No tenés permiso para configurar el flujo China.',
    })
    expect(fn).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
    // Y no pregunta por la clave de otro flujo.
    expect(denyUnlessCanConfigStates).not.toHaveBeenCalled()
    expect(denyUnlessCanConfigPartStates).not.toHaveBeenCalled()
  })

  it('cada flujo pregunta por su propia clave', async () => {
    rpc({ error: null })
    await setPhaseContainerWindow('usa', STATE, true)
    expect(denyUnlessCanConfigStates).toHaveBeenCalledTimes(1)
    await setPhaseContainerWindow('parts', STATE, true)
    expect(denyUnlessCanConfigPartStates).toHaveBeenCalledTimes(1)
  })

  it('el mensaje de la base llega tal cual, sin revalidar', async () => {
    rpc({
      error: {
        code: '42501',
        message: 'No tenés permiso para configurar el flujo de USA.',
      },
    })
    const res = await setPhaseContainerWindow('usa', STATE, false)
    expect(res).toEqual({
      error: 'No tenés permiso para configurar el flujo de USA.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('PT409 se marca como conflicto para ofrecer «Recargar»', async () => {
    rpc({ error: { code: 'PT409', message: 'La fase cambió en otra pestaña' } })
    const res = await setPhaseContainerWindow('usa', STATE, false, 'x')
    expect(res).toEqual({
      error: 'La fase cambió en otra pestaña',
      conflict: true,
    })
  })
})
