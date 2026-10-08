// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
} from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import type { FlowRequirementRow } from '@/features/configuracion/lib/flow-model'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import { resolveFlowRules } from '@/features/configuracion/lib/flow-rules'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * Paso 3b de chapería en `/configuracion/flujos`: «Hacer que bloquee» un requisito «Chapería pagada
 * (umbral)» pregunta cuántos quedarían fuera de regla CON SU %, y «Cambiar %» —subirlo en uno que
 * bloquea— cuenta antes con el % nuevo y pide confirmar si alguien quedaría afuera; bajarlo no
 * pregunta. La acción recibe el % que la pantalla mostraba (PT409 si otra pestaña lo cambió).
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const NOW = '2026-10-05T12:00:00Z'

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#1d4ed8',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: false,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-02T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function makeReq(
  over: Partial<FlowRequirementRow> & { id: string; state_id: string },
): FlowRequirementRow {
  return {
    kind: 'field',
    document_type_id: null,
    field_key: 'transport.carrier',
    is_blocking: false,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    threshold_pct: null,
    ...over,
  } satisfies VehicleStateRequirement
}

const DUI: DocumentType = {
  id: 'dt-dui',
  name: 'DUI',
  description: null,
  is_active: true,
  is_client_visible_allowed: false,
  purpose_key: null,
  expiry_mode: null,
  default_validity_days: null,
  expiry_warn_days: null,
  sort_order: 1,
  created_at: NOW,
  created_by: null,
  updated_at: NOW,
  updated_by: null,
}

const STATES = [
  makeState({ id: 'a', name: 'Subasta', sort_order: 10, is_initial: true }),
  makeState({ id: 'b', name: 'Embarcado', sort_order: 20 }),
  makeState({ id: 'c', name: 'Entregado', sort_order: 30 }),
]

function makeData(requirements: FlowRequirementRow[]): FlujosData {
  return {
    states: STATES,
    transitions: [],
    requirements,
    documentTypes: [DUI],
    vehicleCounts: { b: 5 },
    historyCounts: {},
    autoAssignCounts: {},
    documentUsageCounts: {},
    documentReferenceCounts: {},
    connections: { otherKind: 'parts', otherStates: [], incomingWaits: [] },
    roleGrants: NO_FLOW_ROLE_GRANTS,
    durations: [],
    staleDefaultDays: 15,
  }
}

const ok = () => Promise.resolve({ ok: true as const })

function makeActions(over: Partial<FlujosActions> = {}): FlujosActions {
  return {
    onCreate: ok,
    onUpdate: ok,
    onAddTransition: ok,
    onRemoveTransition: ok,
    onSetTransitionRoles: ok,
    onSetStateRoleRule: ok,
    onDelete: ok,
    onAddRequirement: ok,
    onSetRequirementBlocking: ok,
    onSetRequirementShape: ok,
    onRemoveRequirement: ok,
    onRenameDocumentType: ok,
    onReorder: ok,
    ...over,
  }
}

describe('FlujosScreen — chapería como requisito (paso 3b)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(useRouter).mockReturnValue({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  async function render(
    requirements: FlowRequirementRow[],
    actions: FlujosActions,
  ) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind="usa"
          settings={{ rules: resolveFlowRules('usa'), updatedAt: NOW }}
          data={makeData(requirements)}
          audit={[]}
          canWrite
          canWriteCatalog={false}
          showUsa
          viewableFlows={['usa']}
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
      await Promise.resolve()
    })
  }

  function buttonByText(text: string, scope: ParentNode = container) {
    const found = Array.from(scope.querySelectorAll('button')).find((b) =>
      b.textContent?.trim().endsWith(text),
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  async function selectPhase(name: string) {
    const node = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name),
    )
    if (!node) {
      throw new Error(`No hay nodo «${name}»`)
    }
    await click(node)
  }

  function setPct(value: string) {
    const input = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="number"]'),
    ).find((i) => i.closest('label')?.textContent?.includes('Mínimo pagado'))!
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  const UMBRAL = (over: Partial<FlowRequirementRow> = {}) =>
    makeReq({
      id: 'r-umbral',
      state_id: 'b',
      field_key: 'bodywork.threshold_paid',
      threshold_pct: 50,
      ...over,
    })

  it('«Hacer que bloquee» cuenta con el % del requisito', async () => {
    const onSetRequirementBlocking = vi.fn(ok)
    const onPreviewImpact = vi.fn(() =>
      Promise.resolve({ impact: { checked: 5, unmet: 2 } }),
    )
    await render(
      [UMBRAL()],
      makeActions({ onSetRequirementBlocking, onPreviewImpact }),
    )
    await selectPhase('Embarcado')
    expect(container.textContent).toContain(
      'Chapería pagada (umbral) · al menos 50 %',
    )
    await click(buttonByText('Hacer que bloquee'))
    expect(onPreviewImpact).toHaveBeenCalledWith('b', {
      kind: 'field',
      fieldKey: 'bodywork.threshold_paid',
      thresholdPct: 50,
    })
    expect(document.body.textContent).toContain(
      '2 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla.',
    )
    await click(buttonByText('Sí, que bloquee', document.body))
    expect(onSetRequirementBlocking).toHaveBeenCalledWith('r-umbral', true)
  })

  it('subir el % de uno que bloquea: cuenta con el % nuevo y pide confirmar; manda el % que se veía', async () => {
    const onSetRequirementThreshold = vi.fn(ok)
    const onPreviewImpact = vi.fn(() =>
      Promise.resolve({ impact: { checked: 5, unmet: 3 } }),
    )
    await render(
      [UMBRAL({ is_blocking: true })],
      makeActions({ onSetRequirementThreshold, onPreviewImpact }),
    )
    await selectPhase('Embarcado')
    await click(buttonByText('Cambiar %'))
    setPct('80')
    await click(buttonByText('Guardar'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(onPreviewImpact).toHaveBeenCalledWith('b', {
      kind: 'field',
      fieldKey: 'bodywork.threshold_paid',
      thresholdPct: 80,
    })
    expect(document.body.textContent).toContain(
      'Con 80 %, 3 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla. ¿Guardar igual?',
    )
    expect(onSetRequirementThreshold).not.toHaveBeenCalled()
    await click(buttonByText('Sí, guardar', document.body))
    expect(onSetRequirementThreshold).toHaveBeenCalledWith('r-umbral', 80, 50)
  })

  it('bajarlo (o subir uno que sólo avisa) no pregunta nada', async () => {
    const onSetRequirementThreshold = vi.fn(ok)
    const onPreviewImpact = vi.fn(() =>
      Promise.resolve({ impact: { checked: 5, unmet: 3 } }),
    )
    await render(
      [UMBRAL({ is_blocking: true })],
      makeActions({ onSetRequirementThreshold, onPreviewImpact }),
    )
    await selectPhase('Embarcado')
    await click(buttonByText('Cambiar %'))
    setPct('30')
    await click(buttonByText('Guardar'))
    expect(onPreviewImpact).not.toHaveBeenCalled()
    expect(onSetRequirementThreshold).toHaveBeenCalledWith('r-umbral', 30, 50)
  })

  it('sin la acción del umbral (otro flujo) no hay «Cambiar %»', async () => {
    await render([UMBRAL()], makeActions())
    await selectPhase('Embarcado')
    expect(container.textContent).not.toContain('Cambiar %')
  })
})
