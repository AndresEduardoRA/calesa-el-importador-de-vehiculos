// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FlujosAuditRow } from '@/features/configuracion/queries/flujos-audit'
import { FlowHistory } from './flow-history'

function row(over: Partial<FlujosAuditRow>): FlujosAuditRow {
  return {
    id: 'log-1',
    action: 'transition_updated',
    actor_id: 'u',
    target_table: 'vehicle_state_transitions',
    target_id: 't',
    old_data: null,
    new_data: null,
    created_at: '2026-10-02T10:00:00Z',
    actor: { full_name: 'Dueña Demo' },
    ...over,
  } as FlujosAuditRow
}

describe('FlowHistory — regla de roles (A7)', () => {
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

  it('una concesión en una transición se lee con el rol y la transición por nombre', () => {
    act(() =>
      root.render(
        <FlowHistory
          rows={[
            row({
              old_data: {
                name: 'Grúa → Patio',
                allowed_roles: ['owner', 'admin'],
                extra_roles: [],
              },
              new_data: {
                name: 'Grúa → Patio',
                allowed_roles: ['owner', 'admin'],
                extra_roles: ['Encargado de repuestos'],
              },
            }),
          ]}
        />,
      ),
    )
    const text = container.textContent ?? ''
    expect(text).toContain('Transición actualizada')
    expect(text).toContain(
      '«Encargado de repuestos» ahora puede mover un vehículo de «Grúa → Patio».',
    )
    // Sin el diff crudo de claves del enum.
    expect(text).not.toContain('owner')
  })

  it('el cambio de la lista del enum de una fase se ve con nombres, no con las claves', () => {
    act(() =>
      root.render(
        <FlowHistory
          rows={[
            row({
              action: 'state_updated',
              target_table: 'vehicle_states',
              old_data: { name: 'Patio', allowed_roles: ['owner', 'admin'] },
              new_data: {
                name: 'Patio',
                allowed_roles: ['owner', 'admin', 'advisor'],
              },
            }),
          ]}
        />,
      ),
    )
    const text = container.textContent ?? ''
    expect(text).toContain('Dueño, Admin, Asesor')
    expect(text).not.toContain('advisor')
  })
})
