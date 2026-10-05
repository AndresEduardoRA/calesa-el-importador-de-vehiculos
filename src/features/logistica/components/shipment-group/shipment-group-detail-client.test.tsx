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

describe('ShipmentGroupDetailClient', () => {
  it('cada vehículo muestra su contenedor: es de cada uno, no del embarque', () => {
    render()
    expect(container.textContent).toContain('L-a · Contenedor MSKU1')
    expect(container.textContent).toContain('L-b · Sin contenedor')
  })

  it('con un vehículo en curso en una fase sin asignación, «Editar transporte» queda trabado y el aviso lo nombra', () => {
    render({
      lockedVehicles: [
        {
          id: 'a',
          name: 'Auto a',
          lot: 'L-a',
          phaseName: 'Embarcado (naviera)',
        },
      ],
    })
    expect(button('Editar transporte')?.disabled).toBe(true)
    const notice = container.querySelector('[data-group-locked]')
    expect(notice?.textContent).toContain(
      '«Auto a» (lote L-a) en «Embarcado (naviera)»',
    )
  })

  it('sin traba, «Editar transporte» se abre', () => {
    render()
    expect(button('Editar transporte')?.disabled).toBe(false)
    expect(container.querySelector('[data-group-locked]')).toBeNull()
  })

  it('«Marcar llegó» ofrece sólo las fases a las que el grafo deja ir desde las de los vehículos en curso', () => {
    render()
    act(() => button('Marcar llegó')?.click())
    const options = Array.from(
      document.body.querySelectorAll<HTMLOptionElement>('select option'),
    )
      .map((o) => o.textContent)
      .filter((t) => t !== 'Elegir fase…')
    // El en curso está en Embarcado: sólo Arribado. El entregado (final) no cuenta.
    expect(options).toEqual(['Arribado a puerto Chile'])
  })

  it('si todos terminaron, «Marcar llegó» no se puede usar', () => {
    render({
      vehicles: [vehicle('b', 's-ent')],
      editableCount: 0,
      lastUpdatedAt: null,
    })
    expect(button('Marcar llegó')?.disabled).toBe(true)
    expect(button('Editar transporte')?.disabled).toBe(true)
  })
})
