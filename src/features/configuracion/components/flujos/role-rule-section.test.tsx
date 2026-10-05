// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  UserRole,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import { buildFlowModel } from '@/features/configuracion/lib/flow-model'
import type {
  FlowRoleGrants,
  FlowRoleOption,
} from '@/features/configuracion/lib/flow-role-rules'
import { RoleRuleSection } from './role-rule-section'

function state(id: string, allowed: UserRole[]): VehicleState {
  return {
    id,
    name: `Fase ${id}`,
    color: '#1d4ed8',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: id === 'a' ? 10 : 20,
    allowed_roles: allowed,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: true,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'u',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
  }
}

function transition(
  id: string,
  from: string,
  to: string,
  allowed: UserRole[] | null,
): VehicleStateTransition {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: allowed,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'u',
  }
}

const OK: FlowRoleOption = {
  id: 'r-ok',
  key: 'encargado',
  name: 'Encargado de repuestos',
  isSystem: false,
  isDominated: true,
  missingPermissions: [],
}
const LOCKED: FlowRoleOption = {
  id: 'r-locked',
  key: 'gerente',
  name: 'Gerente',
  isSystem: false,
  isDominated: false,
  missingPermissions: ['Ver finanzas', 'Editar roles'],
}
const SYSTEM: FlowRoleOption = {
  id: 'r-sys',
  key: 'advisor',
  name: 'Asesor',
  isSystem: true,
  isDominated: true,
  missingPermissions: [],
}

describe('RoleRuleSection', () => {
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
  })

  function render({
    transitionRoles = ['owner', 'admin'] as UserRole[] | null,
    grants = {} as Partial<FlowRoleGrants>,
    canWrite = true,
    phaseRoles = ['owner', 'admin', 'advisor'] as UserRole[],
  } = {}) {
    const model = buildFlowModel({
      states: [state('a', ['owner', 'admin']), state('b', phaseRoles)],
      transitions: [transition('t', 'a', 'b', transitionRoles)],
      requirements: [],
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 15,
    })
    const vm = model.byId.get('b')!
    const onSavePhase = vi.fn()
    const onSaveTransition = vi.fn()
    const onRevertTransition = vi.fn()
    act(() => {
      root.render(
        <RoleRuleSection
          vm={vm}
          grants={{
            roles: [OK, LOCKED, SYSTEM],
            byState: {},
            byTransition: {},
            ...grants,
          }}
          canWrite={canWrite}
          busy={false}
          onSavePhase={onSavePhase}
          onSaveTransition={onSaveTransition}
          onRevertTransition={onRevertTransition}
        />,
      )
    })
    return { vm, onSavePhase, onSaveTransition, onRevertTransition }
  }

  function button(label: string | RegExp): HTMLButtonElement {
    const found = Array.from(container.querySelectorAll('button')).find((b) => {
      const name = b.getAttribute('aria-label') ?? b.textContent ?? ''
      return typeof label === 'string'
        ? name.trim() === label
        : label.test(name)
    })
    if (!found) {
      throw new Error(`No hay botón «${String(label)}»`)
    }
    return found
  }

  function checkbox(text: string): HTMLInputElement {
    const found = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ).find((el) => el.closest('label')?.textContent?.includes(text))
    if (!found) {
      throw new Error(`No hay casilla «${text}»`)
    }
    return found
  }

  it('dice explícitamente que dueño y admin siempre pueden, aunque la lista sea {owner}', () => {
    render({ transitionRoles: ['owner'] })
    expect(container.textContent).toContain('Dueño y admin siempre pueden')
    expect(container.textContent).toContain(
      'una lista «sólo dueño» no deja afuera al admin',
    )
    expect(container.textContent).toContain('Siempre pueden')
  })

  it('muestra qué manda: lista propia, o la regla de la fase', () => {
    render({ transitionRoles: ['owner', 'admin'] })
    expect(container.textContent).toContain('Lista propia')
    expect(container.textContent).toContain(
      'Manda la lista propia de esta transición',
    )
    expect(container.textContent).toContain('Hoy no manda en ninguna entrada')

    act(() => root.unmount())
    root = createRoot(container)
    render({ transitionRoles: null })
    expect(container.textContent).toContain('Manda la regla de la fase')
    expect(container.textContent).toContain('Hoy manda en 1 entrada')
  })

  it('lista los roles adicionales concedidos donde manda la regla', () => {
    render({ grants: { byTransition: { t: ['r-ok'] } } })
    expect(container.textContent).toContain('Encargado de repuestos')
  })

  it('sin permiso de escritura todo queda en solo lectura', () => {
    render({ canWrite: false, grants: { byTransition: { t: ['r-ok'] } } })
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(container.querySelectorAll('input')).toHaveLength(0)
    expect(container.textContent).toContain('Sólo lectura')
    // Lo que rige se ve igual.
    expect(container.textContent).toContain('Encargado de repuestos')
  })

  it('no ofrece los roles de sistema y deshabilita con motivo el que no domina', () => {
    render()
    act(() => button(/Editar la regla de la transición/).click())
    const labels = Array.from(container.querySelectorAll('label')).map(
      (l) => l.textContent ?? '',
    )
    expect(
      labels.some((l) => l.startsWith('Asesor') && !l.includes('Los asesores')),
    ).toBe(false)
    expect(checkbox('Encargado de repuestos').disabled).toBe(false)
    const locked = checkbox('Gerente')
    expect(locked.disabled).toBe(true)
    const text = locked.closest('label')!.textContent!
    expect(text).toContain('No podés darlo')
    expect(text).toContain('Ver finanzas y Editar roles')
  })

  it('un rol ya concedido que no domina queda marcado, bloqueado, y viaja al guardar', () => {
    const { onSaveTransition } = render({
      grants: { byTransition: { t: ['r-locked'] } },
    })
    act(() => button(/Editar la regla de la transición/).click())
    const locked = checkbox('Gerente')
    expect(locked.checked).toBe(true)
    expect(locked.disabled).toBe(true)
    expect(locked.closest('label')!.textContent).toContain('No podés quitarlo')

    act(() => checkbox('Encargado de repuestos').click())
    act(() => button('Guardar regla de la transición').click())
    expect(onSaveTransition).toHaveBeenCalledTimes(1)
    expect(onSaveTransition.mock.calls[0]?.[1]).toEqual({
      advisor: false,
      roleIds: ['r-locked', 'r-ok'],
    })
  })

  it('no deja volver a la regla de la fase si quitaría un rol que no domina', () => {
    render({ grants: { byTransition: { t: ['r-locked'] } } })
    expect(button('Usar la regla de la fase').disabled).toBe(true)
    expect(container.textContent).toContain(
      'No se puede volver a la regla de la fase',
    )
  })

  it('«Guardar» sólo se habilita si algo cambió, y avisa en vivo cuando sólo quedan dueño y admin', () => {
    render({
      transitionRoles: ['owner', 'admin', 'advisor'],
      phaseRoles: ['owner', 'admin'],
    })
    act(() => button(/Editar la regla de la transición/).click())
    expect(button('Guardar regla de la transición').disabled).toBe(true)
    expect(container.querySelector('[role="alert"]')).toBeNull()

    act(() => checkbox('Los asesores pueden').click())
    expect(button('Guardar regla de la transición').disabled).toBe(false)
    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('sólo dueño y admin')
    expect(alert?.textContent).toContain('«Fase a»')
    expect(alert?.textContent).toContain('«Fase b» queda cerrada')
  })

  it('una transición que sigue la fase avisa que al guardar tendrá lista propia', () => {
    render({ transitionRoles: null })
    act(() => button(/Editar la regla de la transición/).click())
    expect(container.textContent).toContain(
      'Al guardar pasa a tener su propia lista y deja de seguirla',
    )
    expect(container.textContent).not.toContain('Usar la regla de la fase')
  })

  it('«Usar la regla de la fase» delega en el padre con la transición', () => {
    const { onRevertTransition } = render()
    act(() => button('Usar la regla de la fase').click())
    expect(onRevertTransition).toHaveBeenCalledTimes(1)
    expect(onRevertTransition.mock.calls[0]?.[0]).toMatchObject({
      transitionId: 't',
    })
  })

  it('la regla de la fase se edita aparte y guarda su borrador', () => {
    const { onSavePhase } = render({ transitionRoles: null })
    act(() => button('Editar').click())
    act(() => checkbox('Encargado de repuestos').click())
    act(() => button('Guardar regla de la fase').click())
    expect(onSavePhase).toHaveBeenCalledWith({
      advisor: true,
      roleIds: ['r-ok'],
    })
  })

  it('con todas las entradas con lista propia, la regla de la fase dice cuántas son, que no les aplica y dónde se editan', () => {
    render({ transitionRoles: ['owner', 'admin'] })
    const text = container.textContent ?? ''
    expect(text).toContain('Hoy no manda en ninguna entrada')
    expect(text).toContain('la única transición de entrada tiene lista propia')
    expect(text).toContain('esta regla no le aplica')
    expect(text).toContain('«Transiciones de entrada», más abajo')
  })

  it('al editar la regla de la fase avisa de las transiciones con lista propia, a las que no aplica', () => {
    render({ transitionRoles: ['owner', 'admin'] })
    act(() => button('Editar').click())
    expect(container.textContent).toContain(
      'Una transición de entrada tiene lista propia y esta regla no le aplica: se editan una por una, más abajo.',
    )
  })

  it('si ninguna transición tiene lista propia no hay aviso de listas propias', () => {
    render({ transitionRoles: null })
    expect(container.textContent).not.toContain('lista propia y esta regla no')
    expect(container.textContent).not.toContain('Para cambiar quién mueve')
    act(() => button('Editar').click())
    expect(container.textContent).not.toContain('se editan una por una')
  })
})
