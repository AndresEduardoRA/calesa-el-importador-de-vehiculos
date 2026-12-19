// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleState } from '@/types/database'
import { buildFlowModel } from '@/features/configuracion/lib/flow-model'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { FlowInspector } from './flow-inspector'

function makeState(overrides: Partial<VehicleState> = {}): VehicleState {
  return {
    id: 'state-1',
    name: 'En puerto',
    description: 'Esperando descarga',
    color: '#1d4ed8',
    icon: 'anchor',
    is_initial: false,
    is_final: false,
    allowed_roles: ['owner', 'admin'],
    sort_order: 10,
    is_active: true,
    is_logistics_phase: true,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...overrides,
  }
}

describe('FlowInspector — edición completa de una fase', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function renderInspector(
    stateOverrides: Partial<VehicleState> = {},
    others: VehicleState[] = [],
  ) {
    const model = buildFlowModel({
      states: [makeState(stateOverrides), ...others],
      transitions: [],
      requirements: [],
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 15,
    })
    const vm = model.byId.get('state-1')!
    const onUpdate = vi.fn()
    const onSetLogisticsPhase = vi.fn()

    act(() => {
      root.render(
        <FlowInspector
          vm={vm}
          model={model}
          documentTypes={[]}
          roleGrants={NO_FLOW_ROLE_GRANTS}
          canWrite
          busy={false}
          showUsa
          staleDefaultDays={15}
          onClear={vi.fn()}
          onUpdate={onUpdate}
          onSetActive={vi.fn()}
          onSetLogisticsPhase={onSetLogisticsPhase}
          onAddTransition={vi.fn()}
          onRemoveTransition={vi.fn()}
          onDeleteState={vi.fn()}
          onAddRequirement={vi.fn()}
          onSetRequirementBlocking={vi.fn()}
          onSetRequirementShape={vi.fn()}
          onRemoveRequirement={vi.fn()}
          onRenameDocumentType={vi.fn()}
          onSavePhaseRule={vi.fn()}
          onSaveTransitionRule={vi.fn()}
          onRevertTransitionRule={vi.fn()}
        />,
      )
    })

    return { vm, onUpdate, onSetLogisticsPhase }
  }

  it('permite cambiar explícitamente si participa en logística', () => {
    const { vm, onSetLogisticsPhase } = renderInspector()
    const input = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) =>
      el.parentElement?.textContent?.includes('Es fase de logística'),
    )

    expect(input).toBeDefined()
    act(() => input!.click())
    expect(onSetLogisticsPhase).toHaveBeenCalledWith(vm, false)
  })

  it('E3: la fase de llegada del vehículo ya no es una sección del inspector (vive en «Conexiones»)', () => {
    // B5 la tenía acá, como una casilla por fase. `docs/DECISIONES.md` › «Flujos por origen» la mueve
    // al bloque «Conexiones» de los ajustes del flujo, donde se elige entre todas las
    // fases; su comportamiento se prueba en `flujos-screen-esperas.test.tsx`.
    renderInspector({ counts_as_parts_arrival: true })
    expect(container.textContent).not.toContain('Llegada para repuestos')
    expect(container.textContent).not.toContain(
      'Cuenta como llegada del vehículo para repuestos',
    )
  })

  it('guarda null para volver a heredar el umbral de demora', () => {
    const { onUpdate } = renderInspector({ stale_after_days: 8 })
    const input = container.querySelector<HTMLInputElement>(
      '[aria-label="Días antes de alertar por demora"]',
    )!

    act(() => {
      input.value = ''
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(onUpdate).toHaveBeenCalledWith('state-1', {
      stale_after_days: null,
    })
  })

  it('expone la descripción interna', () => {
    const { onUpdate } = renderInspector()
    const description = container.querySelector<HTMLTextAreaElement>(
      '[aria-label="Descripción interna de la fase"]',
    )!

    act(() => {
      description.value = 'Descargado y listo'
      description.dispatchEvent(new Event('input', { bubbles: true }))
      description.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })

    expect(onUpdate).toHaveBeenCalledWith('state-1', {
      description: 'Descargado y listo',
    })
  })

  it('ya no tiene la casilla de asesores que no hacía nada: la regla de la fase se edita aparte', () => {
    const { onUpdate } = renderInspector()
    const labels = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).map((el) => el.parentElement?.textContent ?? '')

    expect(labels.some((t) => t.includes('Los asesores también pueden'))).toBe(
      false,
    )
    expect(container.textContent).toContain('Dueño y admin siempre pueden')
    expect(onUpdate).not.toHaveBeenCalled()
  })
})
