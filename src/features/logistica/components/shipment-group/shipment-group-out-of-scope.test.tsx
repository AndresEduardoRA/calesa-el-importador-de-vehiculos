// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { ShipmentGroupDetail, ShipmentGroupVehicle } from '../../types'

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('../../actions/shipment-group-actions', () => ({
  applyShipmentGroupArrival: vi.fn(),
  applyShipmentGroupTransition: vi.fn(),
  previewShipmentGroupTransition: vi.fn(),
  setVehicleShipmentReference: vi.fn(),
  saveShipmentGroupTransport: vi.fn(),
  prorateShipmentGroupFreight: vi.fn(),
}))
vi.mock('../../queries/shipment-group-vehicles.client', () => ({
  fetchVehicleShipmentReference: vi.fn(),
  searchShipmentGroupVehicles: vi.fn(),
}))
vi.mock('../../queries/shipment-group-documents.client', () => ({
  uploadShipmentGroupDocument: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/logistica/embarques/grupo',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

import { ShipmentGroupDetailClient } from './shipment-group-detail-client'

/**
 * La página de un embarque (paso de Embarques, H4–H7): la traba de H9 sobre «Editar transporte» y
 * los destinos de «Marcar llegó», que son sólo los que el grafo deja ir desde las fases de los
 * vehículos en curso (H6). Quien decide sigue siendo la base; esto fija lo que la pantalla anticipa.
 */

function state(id: string, name: string, over: Partial<VehicleState> = {}) {
  return { id, name, is_active: true, is_final: false, ...over } as VehicleState
}

const EMBARCADO = state('s-emb', 'Embarcado (naviera)')
const ARRIBADO = state('s-arr', 'Arribado a puerto Chile')
const NACIONALIZACION = state('s-nac', 'En nacionalización')
const ENTREGADO = state('s-ent', 'Entregado', { is_final: true })
const ACTIVE = [EMBARCADO, ARRIBADO, NACIONALIZACION, ENTREGADO]
// Embarcado → Arribado · Arribado → Nacionalización. Entregado no tiene salidas.
const GRAPH = [
  { from_state_id: 's-emb', to_state_id: 's-arr' },
  { from_state_id: 's-arr', to_state_id: 's-nac' },
]

function vehicle(
  id: string,
  stateId: string,
  over: Partial<ShipmentGroupVehicle> = {},
): ShipmentGroupVehicle {
  const s = ACTIVE.find((x) => x.id === stateId)
  return {
    entityVehicleId: id,
    vehicleId: id,
    lot: `L-${id}`,
    name: `Auto ${id}`,
    currentStateId: stateId,
    currentStateName: s?.name ?? null,
    currentStateColor: null,
    containerNumber: id === 'a' ? 'MSKU1' : null,
    isFinal: s?.is_final ?? false,
    transport: {
      carrierId: null,
      carrierName: null,
      originPortId: null,
      originPortName: null,
      destinationPortId: null,
      destinationPortName: null,
      departedAt: null,
      eta: null,
    },
    ...over,
  }
}

function detail(over: Partial<ShipmentGroupDetail> = {}): ShipmentGroupDetail {
  const vehicles = [vehicle('a', 's-emb'), vehicle('b', 's-ent')]
  return {
    reference: 'BK-1',
    vehicles,
    editableCount: 1,
    lastUpdatedAt: '2026-10-05T08:28:22.773334+00:00',
    lockedVehicles: [],
    ...over,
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
  document.body.innerHTML = ''
})

function render(over: Partial<ShipmentGroupDetail> = {}) {
  act(() => {
    root.render(
      <ShipmentGroupDetailClient
        detail={detail(over)}
        readiness={new Map()}
        customsSummary={{ declarations: [], vehiclesWithoutDeclaration: 0 }}
        canWriteTransport
        canWriteExpenses
        canWriteDocuments
        offer={null}
        contactCompanies={[]}
        documentTypes={[]}
        expenseCategories={[]}
        boardStates={[EMBARCADO, ARRIBADO, NACIONALIZACION]}
        activeStates={ACTIVE}
        transitions={GRAPH}
      />,
    )
  })
}

function button(label: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(label),
  )
}

describe('ShipmentGroupDetailClient · filas fuera del alcance de logística', () => {
  it('«Editar transporte» queda trabado y el aviso dice por qué (no hay que probar y esperar el rechazo)', () => {
    render({
      outOfScopeVehicles: [{ id: 'a', name: 'Auto a', lot: 'L-a' }],
    })
    expect(button('Editar transporte')?.disabled).toBe(true)
    const notice = container.querySelector('[data-group-out-of-scope]')
    expect(notice?.textContent).toContain('fuera de tu alcance de logística')
    expect(notice?.textContent).toContain('«Auto a» (lote L-a)')
    // La fila sigue a la vista: la base se la deja leer, y esconderla haría que el conteo de la
    // tarjeta de arriba contradijera la lista.
    expect(container.textContent).toContain('L-a')
    // Lo demás de la tarjeta no se toca.
    expect(button('Marcar llegó')?.disabled).toBe(false)
  })

  it('sin filas fuera de alcance, «Editar transporte» se abre y no hay aviso', () => {
    render({ outOfScopeVehicles: [] })
    expect(button('Editar transporte')?.disabled).toBe(false)
    expect(container.querySelector('[data-group-out-of-scope]')).toBeNull()
  })

  it('con las dos causas a la vez (fase sin asignación y fuera de alcance) las dice las dos', () => {
    render({
      lockedVehicles: [
        {
          id: 'a',
          name: 'Auto a',
          lot: 'L-a',
          phaseName: 'Embarcado (naviera)',
        },
      ],
      outOfScopeVehicles: [{ id: 'a', name: 'Auto a', lot: 'L-a' }],
    })
    expect(container.querySelector('[data-group-locked]')).not.toBeNull()
    expect(container.querySelector('[data-group-out-of-scope]')).not.toBeNull()
    expect(button('Editar transporte')?.disabled).toBe(true)
  })
})
