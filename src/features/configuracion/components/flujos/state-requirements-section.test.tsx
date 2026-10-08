// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DocumentType,
  VehicleState,
  VehicleStateRequirement,
} from '@/types/database'
import {
  buildFlowModel,
  type FlowRequirement,
} from '@/features/configuracion/lib/flow-model'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from '@/features/configuracion/actions/state-requirement-actions'
import { StateRequirementsSection } from './state-requirements-section'

function makeState(overrides: Partial<VehicleState> = {}): VehicleState {
  return {
    id: 'state-1',
    name: 'En puerto',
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

function makeDocType(
  id: string,
  name: string,
  overrides: Partial<DocumentType> = {},
): DocumentType {
  return {
    id,
    name,
    description: null,
    is_active: true,
    is_client_visible_allowed: false,
    purpose_key: null,
    expiry_mode: null,
    default_validity_days: null,
    expiry_warn_days: null,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...overrides,
  }
}

function makeDocRequirement(
  overrides: Partial<VehicleStateRequirement> = {},
): VehicleStateRequirement {
  return {
    id: 'req-1',
    state_id: 'state-1',
    kind: 'document',
    document_type_id: 'doc-1',
    field_key: null,
    is_blocking: false,
    notes: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    wait_part_state_id: null,
    threshold_pct: null,
    ...overrides,
  }
}

describe('StateRequirementsSection — A6, documento y dato', () => {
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
    documentTypes = [makeDocType('doc-1', 'DUI')],
    canWrite = true,
    onAdd = vi.fn(),
    onSetBlocking = vi.fn(),
    onEditShape = vi.fn(),
    onRemove = vi.fn(),
    onRenameDocumentType = vi.fn(),
  }: {
    requirements?: VehicleStateRequirement[]
    documentTypes?: DocumentType[]
    canWrite?: boolean
    onAdd?: (input: AddRequirementInput) => void
    onSetBlocking?: (requirementId: string, isBlocking: boolean) => void
    onEditShape?: (requirementId: string, input: RequirementShapeInput) => void
    onRemove?: (requirement: FlowRequirement) => void
    onRenameDocumentType?: (documentTypeId: string, name: string) => void
  } = {}) {
    const model = buildFlowModel({
      states: [makeState()],
      transitions: [],
      requirements,
      documentTypes,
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
          documentTypes={documentTypes}
          canWrite={canWrite}
          busy={false}
          onAdd={onAdd}
          onSetBlocking={onSetBlocking}
          onEditShape={onEditShape}
          onRemove={onRemove}
          onRenameDocumentType={onRenameDocumentType}
        />,
      )
    })

    return { onAdd, onSetBlocking, onEditShape, onRemove }
  }

  function clickButtonByText(text: string) {
    const button = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!button) {
      throw new Error(`No se encontró un botón con el texto «${text}»`)
    }
    act(() => button.click())
  }

  function clickRadio(text: string) {
    const radio = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((b) => b.textContent?.trim() === text)
    if (!radio) {
      throw new Error(`No se encontró la opción «${text}»`)
    }
    act(() => radio.click())
  }

  function checkboxByLabel(text: string): HTMLInputElement {
    const checkbox = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) => el.parentElement?.textContent?.trim() === text)
    if (!checkbox) {
      throw new Error(`No se encontró el checkbox «${text}»`)
    }
    return checkbox
  }

  function numberInputs(): HTMLInputElement[] {
    return Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="number"]'),
    )
  }

  // Un input `value={...}` (controlado) ignora `input.value = x` llano: React
  // parchea el setter nativo para rastrear el último valor, así que al poner
  // el valor "a mano" el tracker ya queda al día y el evento sintético de
  // `onChange` no se dispara. Hay que pasar por el setter nativo original
  // (mismo truco que usa `fireEvent.change` de testing-library).
  function setInputValue(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('crea un requisito de documento con mínimo/máximo y formato restringido', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')

    const [min, max] = numberInputs()
    setInputValue(min!, '2')
    setInputValue(max!, '4')

    act(() => checkboxByLabel('Restringir formatos').click())
    act(() => checkboxByLabel('PDF').click())

    clickButtonByText('Agregar')

    expect(onAdd).toHaveBeenCalledWith({
      kind: 'document',
      documentTypeId: 'doc-1',
      minFiles: 2,
      maxFiles: 4,
      allowedMimeTypes: ['application/pdf'],
    })
  })

  it('el alta arranca en máximo 1: lo que no se toca es «un archivo», no «sin tope»', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')

    const [min, max] = numberInputs()
    expect(min!.value).toBe('1')
    expect(max!.value).toBe('1')
    clickButtonByText('Agregar')

    expect(onAdd).toHaveBeenCalledWith({
      kind: 'document',
      documentTypeId: 'doc-1',
      minFiles: 1,
      maxFiles: 1,
      allowedMimeTypes: null,
    })
  })

  it('con el máximo vacío —rotulado «sin tope»— manda max NULL', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')

    const [, max] = numberInputs()
    expect(container.textContent).toMatch(/Máximo \(vacío = sin tope\)/)
    expect(max!.placeholder).toBe('sin tope')
    setInputValue(max!, '')
    clickButtonByText('Agregar')

    expect(onAdd).toHaveBeenCalledWith({
      kind: 'document',
      documentTypeId: 'doc-1',
      minFiles: 1,
      maxFiles: null,
      allowedMimeTypes: null,
    })
  })

  it('subir el mínimo por encima del máximo arrastra el máximo, y no toca un «sin tope»', () => {
    render()
    clickButtonByText('Agregar')

    const [min, max] = numberInputs()
    setInputValue(min!, '3')
    expect(max!.value).toBe('3')

    setInputValue(max!, '')
    setInputValue(min!, '5')
    expect(max!.value).toBe('')
  })

  it('la tarjeta del requisito dice «sin tope» cuando no hay máximo, y «1 archivo» cuando es uno', () => {
    render({
      requirements: [
        makeDocRequirement({ id: 'req-1', document_type_id: 'doc-1' }),
        makeDocRequirement({
          id: 'req-2',
          document_type_id: 'doc-2',
          min_files: 2,
        }),
        makeDocRequirement({
          id: 'req-3',
          document_type_id: 'doc-3',
          max_files: 1,
        }),
      ],
      documentTypes: [
        makeDocType('doc-1', 'DUI'),
        makeDocType('doc-2', 'Fotos'),
        makeDocType('doc-3', 'BL'),
      ],
    })

    const text = container.textContent ?? ''
    expect(text).toContain('sin tope de archivos')
    expect(text).toContain('al menos 2 archivos, sin tope')
    expect(text).toContain('1 archivo')
  })

  it('crea un requisito de dato', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')
    clickRadio('Dato')
    clickButtonByText('Agregar')

    expect(onAdd).toHaveBeenCalledWith({
      kind: 'field',
      fieldKey: 'transport.carrier',
    })
  })

  it('no deja mandar un máximo menor que el mínimo', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')

    const [min, max] = numberInputs()
    setInputValue(min!, '4')
    setInputValue(max!, '2')
    clickButtonByText('Agregar')

    expect(onAdd).not.toHaveBeenCalled()
    expect(container.textContent).toMatch(
      /El máximo no puede ser menor que el mínimo/,
    )
  })

  it('no deja restringir formatos sin elegir ninguno', () => {
    const { onAdd } = render()
    clickButtonByText('Agregar')

    act(() => checkboxByLabel('Restringir formatos').click())
    clickButtonByText('Agregar')

    expect(onAdd).not.toHaveBeenCalled()
    expect(container.textContent).toMatch(/Elegí al menos un formato/)
  })

  it('sólo ofrece los grupos de MIME_GROUPS (PDF, Imágenes) — nunca un mime suelto', () => {
    render()
    clickButtonByText('Agregar')
    act(() => checkboxByLabel('Restringir formatos').click())

    const groupCheckboxes = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).filter(
      (el) => el.parentElement?.textContent?.trim() !== 'Restringir formatos',
    )

    expect(groupCheckboxes).toHaveLength(2)
    expect(
      groupCheckboxes.map((el) => el.parentElement?.textContent?.trim()),
    ).toEqual(['PDF', 'Imágenes'])
  })

  it('edita cantidad/formato de un requisito documental existente', () => {
    const { onEditShape } = render({
      requirements: [makeDocRequirement()],
    })

    clickButtonByText('Editar formatos')
    const [min] = numberInputs()
    setInputValue(min!, '3')
    clickButtonByText('Guardar')

    expect(onEditShape).toHaveBeenCalledWith('req-1', {
      minFiles: 3,
      maxFiles: null,
      allowedMimeTypes: null,
    })
  })

  it('avisa que cambiar la forma no saca de la fase a los vehículos que ya están adentro', () => {
    render({
      requirements: [makeDocRequirement()],
      documentTypes: [
        makeDocType('doc-1', 'DUI'),
        makeDocType('doc-2', 'Factura'),
      ],
    })
    clickButtonByText('Agregar')
    expect(container.textContent).toMatch(
      /no saca de la fase a los vehículos que ya están adentro/,
    )

    clickButtonByText('Cancelar')
    clickButtonByText('Editar formatos')
    expect(container.textContent).toMatch(
      /no saca de la fase a los vehículos que ya están adentro/,
    )
  })

  it('en solo lectura no ofrece agregar, editar, bloquear ni quitar', () => {
    render({ requirements: [makeDocRequirement()], canWrite: false })

    expect(
      Array.from(container.querySelectorAll('button')).some(
        (b) => b.textContent?.trim() === 'Agregar',
      ),
    ).toBe(false)
    expect(container.textContent).not.toMatch(/Editar formatos/)
    expect(container.textContent).not.toMatch(/Hacer que bloquee/)
    expect(container.textContent).not.toMatch(/Renombrar/)
  })
})
