// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type { VehicleState } from '@/types/database'
import type { FlujosData } from '@/features/configuracion/queries/flujos'
import { NO_FLOW_ROLE_GRANTS } from '@/features/configuracion/lib/flow-role-rules'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'
import { FlujosScreen, type FlujosActions } from './flujos-screen'

/**
 * «Ajustes del flujo» → Reglas (F1 de `docs/DECISIONES.md` › «Flujos por origen»), integrado
 * en `FlujosScreen`: encender y apagar una regla llama a `onSetFlowRule` con el
 * `updated_at` leído, la demora pide confirmar, una regla de marca con fases
 * marcadas no se apaga desde acá, y con la regla apagada la sección del inspector
 * desaparece. Los tests de la pantalla sin `settings` (`flujos-screen.test.tsx`,
 * `flujos-screen-repuestos.test.tsx`) no cambian: sin `settings` no hay panel.
 */

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))

const UPDATED_AT = '2026-10-03T12:00:00Z'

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
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function makeData(states: VehicleState[]): FlujosData {
  return {
    states,
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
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
    onReorder: ok,
    onSetFlowRule: ok,
    ...over,
  }
}

describe('FlujosScreen — Ajustes del flujo · Reglas', () => {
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

  const UNMARKED = [
    makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
    makeState({ id: 'Beta', sort_order: 20 }),
  ]

  async function render({
    kind = 'usa',
    states = UNMARKED,
    rules = resolveFlowRules(kind),
    actions = makeActions(),
    canWrite = true,
  }: {
    kind?: 'usa' | 'parts'
    states?: VehicleState[]
    rules?: FlowRules
    actions?: FlujosActions
    canWrite?: boolean
  } = {}) {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind={kind}
          settings={{ rules, updatedAt: UPDATED_AT }}
          data={makeData(states)}
          audit={[]}
          canWrite={canWrite}
          canWriteCatalog={false}
          showUsa
          actions={actions}
        />,
      )
      await Promise.resolve()
    })
  }

  function rule(label: string): HTMLButtonElement {
    const found = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="switch"]'),
    ).find((b) => b.getAttribute('aria-label')?.startsWith(`${label}:`))
    if (!found) {
      throw new Error(`No hay interruptor «${label}»`)
    }
    return found
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
      await Promise.resolve()
    })
  }

  function dialogButton(text: string): HTMLButtonElement {
    const found = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    )
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  it('USA: las cuatro reglas a la vista, encendidas (sin fila es lo de hoy)', async () => {
    await render()
    expect(container.textContent).toContain('Ajustes del flujo')
    for (const label of [
      'Participación en logística',
      'Alerta por demora',
      'Vitrina del sitio',
      'Portal del cliente',
    ]) {
      expect(rule(label).getAttribute('aria-checked'), label).toBe('true')
      expect(rule(label).disabled, label).toBe(false)
    }
  })

  it('sin `settings` no hay panel (la pantalla de siempre)', async () => {
    await act(async () => {
      root.render(
        <FlujosScreen
          kind="usa"
          data={makeData(UNMARKED)}
          audit={[]}
          canWrite
          canWriteCatalog={false}
          showUsa
          actions={makeActions()}
        />,
      )
      await Promise.resolve()
    })
    expect(container.textContent).not.toContain('Ajustes del flujo')
  })

  it('apagar el portal (sin fases marcadas) llama a onSetFlowRule con el updated_at leído', async () => {
    const onSetFlowRule = vi.fn(ok)
    await render({ actions: makeActions({ onSetFlowRule }) })
    await click(rule('Portal del cliente'))
    expect(onSetFlowRule).toHaveBeenCalledWith(
      'client_portal',
      false,
      UPDATED_AT,
    )
  })

  it('con fases marcadas la regla no se apaga desde acá: se dice qué desmarcar', async () => {
    await render({
      states: [
        makeState({ id: 'Alfa', sort_order: 10, is_public_listing: true }),
        makeState({ id: 'Beta', sort_order: 20, is_public_listing: true }),
        makeState({ id: 'Gamma', sort_order: 30 }),
      ],
    })
    expect(rule('Vitrina del sitio').disabled).toBe(true)
    expect(container.textContent).toContain(
      'Para apagarla, desmarcá primero «Alfa» y «Beta».',
    )
    // Las otras reglas siguen sueltas.
    expect(rule('Portal del cliente').disabled).toBe(false)
  })

  it('la demora pide confirmar —y dice qué cambia mañana— antes de apagarse', async () => {
    const onSetFlowRule = vi.fn(ok)
    await render({ actions: makeActions({ onSetFlowRule }) })
    await click(rule('Alerta por demora'))

    expect(onSetFlowRule).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('deja de avisar')
    expect(document.body.textContent).toContain('«trabados»')

    await click(dialogButton('Apagar'))
    expect(onSetFlowRule).toHaveBeenCalledWith('stale_alert', false, UPDATED_AT)
  })

  it('cancelar el diálogo de la demora no escribe nada', async () => {
    const onSetFlowRule = vi.fn(ok)
    await render({ actions: makeActions({ onSetFlowRule }) })
    await click(rule('Alerta por demora'))
    await click(dialogButton('Cancelar'))
    expect(onSetFlowRule).not.toHaveBeenCalled()
  })

  it('encender la demora también lo anuncia: empieza a avisar al día siguiente', async () => {
    const onSetFlowRule = vi.fn(ok)
    await render({
      rules: resolveFlowRules('usa', { stale_alert: false }),
      actions: makeActions({ onSetFlowRule }),
    })
    await click(rule('Alerta por demora'))
    expect(document.body.textContent).toContain('Desde mañana')
    await click(dialogButton('Encender'))
    expect(onSetFlowRule).toHaveBeenCalledWith('stale_alert', true, UPDATED_AT)
  })

  it('el rechazo de la base llega tal cual, y un conflicto ofrece recargar', async () => {
    const onSetFlowRule = vi.fn(() =>
      Promise.resolve({
        error: 'Las reglas del flujo de USA cambiaron en otra pestaña.',
        conflict: true,
      }),
    )
    await render({ actions: makeActions({ onSetFlowRule }) })
    await click(rule('Portal del cliente'))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'cambiaron en otra pestaña',
    )
    expect(container.textContent).toContain('Recargar')
  })

  it('sin la clave de configurar el flujo, todo se ve y nada se toca', async () => {
    await render({ canWrite: false })
    expect(rule('Alerta por demora').disabled).toBe(true)
    expect(rule('Vitrina del sitio').disabled).toBe(true)
    expect(container.textContent).toContain('permiso de configurar este flujo')
  })

  it('con la vitrina y la demora apagadas, sus secciones desaparecen del inspector y de «Revisar»', async () => {
    const states = [
      makeState({ id: 'Alfa', sort_order: 10, is_initial: true }),
      makeState({ id: 'Beta', sort_order: 20 }),
    ]
    await render({
      states,
      rules: resolveFlowRules('usa', {
        stale_alert: false,
        public_showcase: false,
      }),
    })
    const node = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Beta'),
    )
    await click(node!)
    const text = container.textContent ?? ''
    expect(text).not.toContain('Vitrina del sitio público')
    expect(text).not.toContain('Fase vitrina')
    expect(text).not.toContain('Umbral de demora')
    expect(text).not.toContain('por defecto')
    // La logística y el portal, que siguen encendidos, sí están.
    expect(text).toContain('Participación en logística')
    expect(text).toContain('Portal del cliente')
  })

  it('Repuestos: las cuatro reglas se ven apagadas, sin interruptor y con su motivo', async () => {
    await render({ kind: 'parts' })
    const switches = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="switch"]'),
    )
    expect(switches).toHaveLength(4)
    for (const s of switches) {
      expect(s.disabled).toBe(true)
      expect(s.getAttribute('aria-checked')).toBe('false')
    }
    const text = container.textContent ?? ''
    expect(text.match(/No disponible en este flujo/g)).toHaveLength(4)
    expect(text).toContain('Todavía no hay quien la lea en Repuestos.')
  })
})
