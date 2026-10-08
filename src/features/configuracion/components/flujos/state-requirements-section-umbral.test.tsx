// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleState, VehicleStateRequirement } from '@/types/database'
import { buildFlowModel } from '@/features/configuracion/lib/flow-model'
import type { RequirementCandidate } from '@/features/configuracion/lib/phase-out-of-rule'
import type { AddRequirementInput } from '@/features/configuracion/actions/state-requirement-actions'
import { StateRequirementsSection } from './state-requirements-section'

/**
 * Paso 3b de chapería: en «Qué pide para entrar», tipo «Dato», las tres claves de chapería aparecen
 * solas desde el catálogo; «Chapería pagada (umbral)» pide un «Mínimo pagado (%)» obligatorio
 * (0 < x ≤ 100) que viaja como `thresholdPct`, con el «cuántos quedarían» del candidato con su %. La
 * lista lo muestra «· al menos 50 %», y «Cambiar %» edita el % de un requisito existente.
 */

function makeState(overrides: Partial<VehicleState> = {}): VehicleState {
  return {
    id: 'state-1',
    name: 'Chaperio',
    description: null,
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

function makeFieldRequirement(
  overrides: Partial<VehicleStateRequirement> = {},
): VehicleStateRequirement {
  return {
    id: 'req-1',
    state_id: 'state-1',
    kind: 'field',
    document_type_id: null,
    field_key: 'bodywork.threshold_paid',
    is_blocking: false,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    threshold_pct: 50,
    ...overrides,
  }
}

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

function render({
  requirements = [],
  onAdd = vi.fn(),
  onSetThreshold,
  onPreviewImpact,
}: {
  requirements?: VehicleStateRequirement[]
  onAdd?: (input: AddRequirementInput) => void
  onSetThreshold?: (id: string, pct: number) => void
  onPreviewImpact?: (
    c: RequirementCandidate,
  ) => Promise<{ checked: number; unmet: number } | null>
} = {}) {
  const model = buildFlowModel({
    states: [makeState()],
    transitions: [],
    requirements,
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
  })
  const vm = model.byId.get('state-1')!
  act(() => {
    root.render(
      <StateRequirementsSection
        vm={vm}
        documentTypes={[]}
        canWrite
        busy={false}
        onAdd={onAdd}
        onSetBlocking={vi.fn()}
        onEditShape={vi.fn()}
        onRemove={vi.fn()}
        onRenameDocumentType={vi.fn()}
        {...(onSetThreshold ? { onSetThreshold } : {})}
        {...(onPreviewImpact ? { onPreviewImpact } : {})}
      />,
    )
  })
  return { onAdd }
}

function clickButton(text: string) {
  const button = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.trim().endsWith(text),
  )
  if (!button) {
    throw new Error(`No se encontró un botón «${text}»`)
  }
  act(() => button.click())
}

function setNative(
  el: HTMLInputElement | HTMLSelectElement,
  value: string,
  event: 'input' | 'change',
) {
  const proto =
    el.tagName === 'SELECT'
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  act(() => {
    setter.call(el, value)
    el.dispatchEvent(new Event(event, { bubbles: true }))
  })
}

/** Abre el alta y elige «Dato» (USA arranca en «Documento»). */
function openFieldForm() {
  clickButton('Agregar')
  const radio = Array.from(
    container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ).find((b) => b.textContent?.trim() === 'Dato')!
  act(() => radio.click())
}

function fieldSelect(): HTMLSelectElement {
  return container.querySelector<HTMLSelectElement>(
    'select[aria-label="Dato"]',
  )!
}

function pctInput(): HTMLInputElement | null {
  return (
    Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="number"]'),
    ).find((i) =>
      i.closest('label')?.textContent?.includes('Mínimo pagado (%)'),
    ) ?? null
  )
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
  })
}

describe('el alta de «Chapería pagada (umbral)»', () => {
  it('las tres claves de chapería se ofrecen solas, desde el catálogo', () => {
    render()
    clickButton('Agregar')
    const radio = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.trim() === 'Dato')!
    act(() => radio.click())
    const labels = Array.from(fieldSelect().options).map((o) => o.textContent)
    expect(labels).toEqual(
      expect.arrayContaining([
        'Presupuesto de chapería',
        'Chapista',
        'Chapería pagada (umbral)',
      ]),
    )
  })

  it('el % aparece sólo con esa clave, es obligatorio y viaja como thresholdPct', () => {
    const { onAdd } = render()
    openFieldForm()
    expect(pctInput()).toBeNull()
    setNative(fieldSelect(), 'bodywork.budget', 'change')
    expect(pctInput()).toBeNull()

    setNative(fieldSelect(), 'bodywork.threshold_paid', 'change')
    expect(pctInput()).not.toBeNull()
    expect(pctInput()!.required).toBe(true)

    // Sin %: no se manda, se dice por qué.
    clickButton('Agregar')
    expect(onAdd).not.toHaveBeenCalled()
    expect(container.textContent).toContain(
      'Poné el mínimo pagado: un porcentaje mayor que 0 y hasta 100.',
    )

    // Fuera de rango: tampoco.
    setNative(pctInput()!, '0', 'input')
    clickButton('Agregar')
    setNative(pctInput()!, '120', 'input')
    clickButton('Agregar')
    expect(onAdd).not.toHaveBeenCalled()

    setNative(pctInput()!, '50', 'input')
    clickButton('Agregar')
    expect(onAdd).toHaveBeenCalledWith({
      kind: 'field',
      fieldKey: 'bodywork.threshold_paid',
      thresholdPct: 50,
    })
  })

  it('una clave sin umbral se manda como siempre, sin thresholdPct', () => {
    const { onAdd } = render()
    openFieldForm()
    setNative(fieldSelect(), 'bodywork.shop', 'change')
    clickButton('Agregar')
    expect(onAdd).toHaveBeenCalledWith({
      kind: 'field',
      fieldKey: 'bodywork.shop',
    })
  })

  it('el «cuántos quedarían» se pregunta con el % tipeado (sin un % válido, no se pregunta)', async () => {
    const onPreviewImpact = vi.fn(() =>
      Promise.resolve({ checked: 3, unmet: 2 }),
    )
    render({ onPreviewImpact })
    openFieldForm()
    setNative(fieldSelect(), 'bodywork.threshold_paid', 'change')
    expect(onPreviewImpact).not.toHaveBeenCalledWith(
      expect.objectContaining({ fieldKey: 'bodywork.threshold_paid' }),
    )
    setNative(pctInput()!, '50', 'input')
    await flush()
    expect(onPreviewImpact).toHaveBeenLastCalledWith({
      kind: 'field',
      fieldKey: 'bodywork.threshold_paid',
      thresholdPct: 50,
    })
    expect(
      container.querySelector('[data-testid="impact-hint"]')?.textContent,
    ).toContain('2 de los 3 vehículos que están acá no lo cumplen hoy')
  })
})

describe('el requisito en la lista', () => {
  it('se muestra «Chapería pagada (umbral) · al menos 50 %» y, bloqueante, dice qué pide', () => {
    render({ requirements: [makeFieldRequirement({ is_blocking: true })] })
    expect(container.textContent).toContain(
      'Chapería pagada (umbral) · al menos 50 %',
    )
    expect(container.textContent).toContain(
      'Ningún vehículo entra a «Chaperio» sin al menos el 50 % del presupuesto de chapería pagado.',
    )
  })

  it('«Cambiar %» edita el % y lo manda (otro valor); el mismo no manda nada', () => {
    const onSetThreshold = vi.fn()
    render({ requirements: [makeFieldRequirement()], onSetThreshold })
    clickButton('Cambiar %')
    expect(pctInput()!.value).toBe('50')
    clickButton('Guardar')
    expect(onSetThreshold).not.toHaveBeenCalled()

    clickButton('Cambiar %')
    setNative(pctInput()!, '0', 'input')
    clickButton('Guardar')
    expect(onSetThreshold).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Poné el mínimo pagado')

    setNative(pctInput()!, '75.5', 'input')
    clickButton('Guardar')
    expect(onSetThreshold).toHaveBeenCalledWith('req-1', 75.5)
  })

  it('sin la acción (Repuestos, China, o sin permiso) no se ofrece «Cambiar %»', () => {
    render({ requirements: [makeFieldRequirement()] })
    expect(container.textContent).not.toContain('Cambiar %')
  })

  it('una clave sin umbral no muestra «al menos» ni «Cambiar %»', () => {
    render({
      requirements: [
        makeFieldRequirement({
          field_key: 'bodywork.budget',
          threshold_pct: null,
        }),
      ],
      onSetThreshold: vi.fn(),
    })
    expect(container.textContent).toContain('Presupuesto de chapería')
    expect(container.textContent).not.toMatch(/al menos|Cambiar %/)
  })
})
