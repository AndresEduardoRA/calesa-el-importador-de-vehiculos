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
import type { OutOfRuleByPhase } from '@/lib/phase-out-of-rule'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * «Fuera de regla» en `/configuracion/flujos` (H3 de `docs/DECISIONES.md` › «Flujos por origen»): el inspector de
 * la fase lista quiénes están en ella sin cumplir lo que pide (con un enlace a cada ficha), y el
 * aviso de volver bloqueante un requisito —o de agregarlo, o de cambiarle la forma— dice cuántos
 * quedarían fuera de regla. Lo que se cuenta lo calcula la base: acá se prueba que la pantalla lo
 * muestra donde corresponde y no inventa nada cuando no hay número.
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

const OUT_OF_RULE: OutOfRuleByPhase = {
  b: {
    total: 3,
    items: [
      {
        id: 'v1',
        name: 'Toyota Hilux · lote 56001',
        href: '/vehiculos/usa/v1',
        fields: ['Naviera'],
        docs: ['DUI (0 de 1)'],
      },
      {
        id: 'v2',
        name: 'Kia Sportage · lote 56002',
        href: '/vehiculos/usa/v2',
        fields: [],
        docs: ['DUI (hay 3, máx. 2)'],
      },
    ],
  },
}

function makeData(
  requirements: FlowRequirementRow[],
  outOfRule?: OutOfRuleByPhase,
): FlujosData {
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
    ...(outOfRule ? { outOfRule } : {}),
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

describe('FlujosScreen — fuera de regla (H3)', () => {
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

  async function render({
    requirements = [],
    outOfRule,
    actions = makeActions(),
  }: {
    requirements?: FlowRequirementRow[]
    outOfRule?: OutOfRuleByPhase
    actions?: FlujosActions
  } = {}) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind="usa"
          settings={{ rules: resolveFlowRules('usa'), updatedAt: NOW }}
          data={makeData(requirements, outOfRule)}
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
    const found = Array.from(scope.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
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

  const section = () =>
    container.querySelector<HTMLElement>('[data-testid="out-of-rule"]')

  describe('el inspector de la fase', () => {
    it('lista quiénes están fuera de regla, con un enlace a cada ficha y lo que les falta', async () => {
      await render({ outOfRule: OUT_OF_RULE })
      await selectPhase('Embarcado')
      const s = section()
      expect(s).not.toBeNull()
      expect(s!.textContent).toContain('3 vehículos fuera de regla')
      const links = Array.from(s!.querySelectorAll('a')).map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ])
      expect(links).toEqual([
        ['Toyota Hilux · lote 56001', '/vehiculos/usa/v1'],
        ['Kia Sportage · lote 56002', '/vehiculos/usa/v2'],
      ])
      expect(s!.textContent).toContain('Falta: Naviera, DUI (0 de 1)')
      expect(s!.textContent).toContain('Falta: DUI (hay 3, máx. 2)')
    })

    it('dice cuántos más hay cuando el lector acotó la lista, y no saca a nadie de la fase', async () => {
      await render({ outOfRule: OUT_OF_RULE })
      await selectPhase('Embarcado')
      expect(section()!.textContent).toContain('y 1 más')
      expect(section()!.textContent).toContain(
        'Siguen en la fase y se pueden editar',
      )
    })

    it('una fase sin nadie fuera de regla no monta el bloque, y sin datos del lector tampoco', async () => {
      await render({ outOfRule: OUT_OF_RULE })
      await selectPhase('Entregado')
      expect(section()).toBeNull()

      act(() => root.unmount())
      root = createRoot(container)
      await render()
      await selectPhase('Embarcado')
      expect(section()).toBeNull()
    })

    it('singular y género: un solo vehículo fuera de regla', async () => {
      await render({
        outOfRule: {
          b: { total: 1, items: [OUT_OF_RULE.b!.items[0]!] },
        },
      })
      await selectPhase('Embarcado')
      expect(section()!.textContent).toContain('1 vehículo fuera de regla')
      expect(section()!.textContent).not.toContain('más')
    })
  })

  describe('hacer que bloquee un requisito con gente adentro', () => {
    const FIELD = makeReq({ id: 'r-carrier', state_id: 'b' })

    it('el confirm dice cuántos quedarían fuera de regla, y pregunta por el requisito tal cual está', async () => {
      const onSetRequirementBlocking = vi.fn(ok)
      const onPreviewImpact = vi.fn(() =>
        Promise.resolve({ impact: { checked: 5, unmet: 3 } }),
      )
      await render({
        requirements: [FIELD],
        actions: makeActions({ onSetRequirementBlocking, onPreviewImpact }),
      })
      await selectPhase('Embarcado')
      await click(buttonByText('Hacer que bloquee'))
      expect(onPreviewImpact).toHaveBeenCalledWith('b', {
        kind: 'field',
        fieldKey: 'transport.carrier',
      })
      const dialog = document.body.textContent ?? ''
      // Lo de siempre sigue diciéndose…
      expect(dialog).toContain('Los que ya están adentro no se tocan')
      // …y ahora también cuántos quedarían afuera.
      expect(dialog).toContain(
        '3 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla.',
      )
      expect(onSetRequirementBlocking).not.toHaveBeenCalled()
      await click(buttonByText('Sí, que bloquee', document.body))
      expect(onSetRequirementBlocking).toHaveBeenCalledWith('r-carrier', true)
    })

    it('si todos ya lo cumplen, lo dice (ninguno quedaría fuera de regla)', async () => {
      await render({
        requirements: [FIELD],
        actions: makeActions({
          onPreviewImpact: () =>
            Promise.resolve({ impact: { checked: 5, unmet: 0 } }),
        }),
      })
      await selectPhase('Embarcado')
      await click(buttonByText('Hacer que bloquee'))
      expect(document.body.textContent).toContain(
        'Los 5 vehículos que están acá ya lo cumplen: ninguno quedaría fuera de regla.',
      )
    })

    it('un documento se pregunta con su forma (mínimo, tope y formatos) tal como está guardada', async () => {
      const onPreviewImpact = vi.fn(() =>
        Promise.resolve({ impact: { checked: 2, unmet: 1 } }),
      )
      await render({
        requirements: [
          makeReq({
            id: 'r-dui',
            state_id: 'b',
            kind: 'document',
            field_key: null,
            document_type_id: 'dt-dui',
            min_files: 2,
            max_files: 3,
            allowed_mime_types: ['application/pdf'],
          }),
        ],
        actions: makeActions({ onPreviewImpact }),
      })
      await selectPhase('Embarcado')
      await click(buttonByText('Hacer que bloquee'))
      expect(onPreviewImpact).toHaveBeenCalledWith('b', {
        kind: 'document',
        documentTypeId: 'dt-dui',
        minFiles: 2,
        maxFiles: 3,
        allowedMimeTypes: ['application/pdf'],
      })
      expect(document.body.textContent).toContain(
        '1 de los 2 vehículos que están acá no lo cumple hoy: quedaría fuera de regla.',
      )
    })

    it('sin número (la pantalla no lo ofrece, la base falló o no hay nadie) el aviso es el de siempre', async () => {
      for (const onPreviewImpact of [
        undefined,
        () => Promise.resolve({ error: 'boom' }),
        () => Promise.resolve({ impact: { checked: 0, unmet: 0 } }),
      ]) {
        act(() => root.unmount())
        root = createRoot(container)
        document.body.innerHTML = ''
        document.body.appendChild(container)
        await render({
          requirements: [FIELD],
          actions: makeActions(onPreviewImpact ? { onPreviewImpact } : {}),
        })
        await selectPhase('Embarcado')
        await click(buttonByText('Hacer que bloquee'))
        const dialog = document.body.textContent ?? ''
        expect(dialog).toContain('Los que ya están adentro no se tocan')
        expect(dialog).not.toContain('fuera de regla')
        await click(buttonByText('Cancelar', document.body))
      }
    })
  })

  describe('cambiar la forma de un documento que bloquea', () => {
    const DOC = (blocking: boolean) =>
      makeReq({
        id: 'r-dui',
        state_id: 'b',
        kind: 'document',
        field_key: null,
        document_type_id: 'dt-dui',
        is_blocking: blocking,
      })

    async function editMinTo(value: string) {
      await click(buttonByText('Editar formatos'))
      const min = Array.from(container.querySelectorAll('label'))
        .find((l) => l.textContent?.includes('Mínimo'))!
        .querySelector('input')!
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!
        setter.call(min, value)
        min.dispatchEvent(new Event('input', { bubbles: true }))
        await Promise.resolve()
      })
      await click(buttonByText('Guardar'))
    }

    it('si alguien quedaría fuera de regla, lo cuenta y pide confirmar; cancelar no guarda', async () => {
      const onSetRequirementShape = vi.fn(ok)
      const onPreviewImpact = vi.fn(() =>
        Promise.resolve({ impact: { checked: 5, unmet: 4 } }),
      )
      await render({
        requirements: [DOC(true)],
        actions: makeActions({ onSetRequirementShape, onPreviewImpact }),
      })
      await selectPhase('Embarcado')
      await editMinTo('3')
      expect(onPreviewImpact).toHaveBeenCalledWith('b', {
        kind: 'document',
        documentTypeId: 'dt-dui',
        minFiles: 3,
        maxFiles: null,
        allowedMimeTypes: null,
      })
      expect(document.body.textContent).toContain(
        '4 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla. ¿Guardar igual?',
      )
      await click(buttonByText('Cancelar', document.body))
      expect(onSetRequirementShape).not.toHaveBeenCalled()
    })

    it('la frase sigue a «Con este formato,» en minúscula cuando empieza por «El único…»', async () => {
      await render({
        requirements: [DOC(true)],
        actions: makeActions({
          onPreviewImpact: () =>
            Promise.resolve({ impact: { checked: 1, unmet: 1 } }),
        }),
      })
      await selectPhase('Embarcado')
      await editMinTo('3')
      expect(document.body.textContent).toContain(
        'Con este formato, el único vehículo que está acá no lo cumple hoy: quedaría fuera de regla. ¿Guardar igual?',
      )
    })

    it('confirmar guarda; y si nadie queda afuera guarda sin preguntar', async () => {
      const onSetRequirementShape = vi.fn(ok)
      let unmet = 4
      await render({
        requirements: [DOC(true)],
        actions: makeActions({
          onSetRequirementShape,
          onPreviewImpact: () =>
            Promise.resolve({ impact: { checked: 5, unmet } }),
        }),
      })
      await selectPhase('Embarcado')
      await editMinTo('3')
      await click(buttonByText('Sí, guardar', document.body))
      expect(onSetRequirementShape).toHaveBeenCalledTimes(1)

      unmet = 0
      await editMinTo('2')
      expect(onSetRequirementShape).toHaveBeenCalledTimes(2)
      expect(document.body.textContent).not.toContain('¿Guardar igual?')
    })

    it('un documento que sólo avisa no cuenta ni pregunta: no frena a nadie', async () => {
      const onSetRequirementShape = vi.fn(ok)
      const onPreviewImpact = vi.fn(() =>
        Promise.resolve({ impact: { checked: 5, unmet: 4 } }),
      )
      await render({
        requirements: [DOC(false)],
        actions: makeActions({ onSetRequirementShape, onPreviewImpact }),
      })
      await selectPhase('Embarcado')
      await editMinTo('3')
      expect(onPreviewImpact).not.toHaveBeenCalled()
      expect(onSetRequirementShape).toHaveBeenCalledTimes(1)
    })
  })

  describe('agregar un requisito', () => {
    it('al elegir un dato avisa cuántos quedarían fuera de regla si después se lo hace bloquear', async () => {
      const onPreviewImpact = vi.fn(() =>
        Promise.resolve({ impact: { checked: 5, unmet: 2 } }),
      )
      await render({ actions: makeActions({ onPreviewImpact }) })
      await selectPhase('Embarcado')
      await click(buttonByText('Agregar'))
      await click(
        Array.from(
          container.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
        ).find((b) => b.textContent?.trim() === 'Dato')!,
      )
      const hint = container.querySelector('[data-testid="impact-hint"]')
      expect(hint?.textContent).toContain('Si después lo hacés bloquear:')
      expect(hint?.textContent).toContain(
        '2 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla.',
      )
      expect(onPreviewImpact).toHaveBeenLastCalledWith('b', {
        kind: 'field',
        fieldKey: expect.any(String),
      })
    })

    it('sin número no dice nada', async () => {
      await render()
      await selectPhase('Embarcado')
      await click(buttonByText('Agregar'))
      expect(container.querySelector('[data-testid="impact-hint"]')).toBeNull()
    })
  })
})
