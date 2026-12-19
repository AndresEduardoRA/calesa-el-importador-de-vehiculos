import { describe, expect, it } from 'vitest'

import { flowWaitsEvaluationProbe } from '../../../../test/sql-parity/catalog'
import { computeTransitionBlock } from './state-transition'
import {
  PARTS_WAIT_LABEL_PREFIX,
  groupWaitsByVehicle,
  isPartsWaitLabel,
  type VehicleWaitRow,
} from './vehicle-waits'

/**
 * El espejo de TypeScript de una espera (E2 de `docs/DECISIONES.md` › «Flujos por origen») contra lo
 * que la base HIZO de verdad, medido por la sonda de `flow-waits-evaluation-probe.ts`.
 *
 * `computeTransitionBlock` (con las esperas de `vehicle_waits()`) es lo que muestran la cadena,
 * la bandeja, el avance en lote, el dashboard, el selector de fase de la ficha y el paso
 * guiado ANTES de confirmar; `change_vehicle_state` es lo que decide al confirmar. Si dijeran
 * cosas distintas, la pantalla habilitaría un movimiento que la base rechaza (o al revés).
 * Acá, para cada vehículo de la sonda —sin proyecto, con el proyecto cerrado, sólo sobrantes,
 * con un pendiente, con un «PERDIDO», con todos llegados…—, el espejo frena **si y sólo si**
 * la base rechazó, y el motivo que dice es el que la base puso en su mensaje.
 */

const probe = flowWaitsEvaluationProbe()

/** El vehículo de la sonda (`E2 wN`) de cada caso de `vehicleMoves.byCase`. */
const VEHICLE_OF_CASE: Record<string, string> = {
  'sin proyecto': 'E2 w0',
  'proyecto cerrado': 'E2 w1',
  'sólo sobrantes': 'E2 w2',
  'llegó, pasó, pendiente': 'E2 w3',
  'llegó, pendiente, perdido': 'E2 w4',
  'llegó y perdido': 'E2 w5',
  'proyecto sin repuestos': 'E2 w6',
  'todos llegaron': 'E2 w7',
}

const rows = probe.readers.vehicleWaits.owner as {
  vehicle: string
  phase: string
  wait_state_name: string
  is_blocking: boolean
  total: number
  arrived: number
  ended: number
  pending: number
  label: string
}[]

/** Las filas del RPC como las lee el espejo, con el NOMBRE de la fase como id (sólo importa la identidad). */
function factsOf(vehicle: string) {
  const asRows: VehicleWaitRow[] = rows
    .filter((r) => r.vehicle === vehicle)
    .map((r) => ({
      vehicle_id: r.vehicle,
      state_id: r.phase,
      wait_state_name: r.wait_state_name,
      is_blocking: r.is_blocking,
      total: r.total,
      arrived: r.arrived,
      ended: r.ended,
      pending: r.pending,
      label: r.label,
    }))
  return groupWaitsByVehicle(asRows).get(vehicle)
}

function mirrorReason(vehicle: string): string | null {
  return computeTransitionBlock({
    fromStateId: 'Sonda E2 V origen',
    toStateId: 'Sonda E2 V entregado',
    transitionsFrom: new Map([
      ['Sonda E2 V origen', new Set(['Sonda E2 V entregado'])],
    ]),
    requirementsByState: new Map(),
    approvedDocs: [],
    ...(factsOf(vehicle) ? { waits: factsOf(vehicle)! } : {}),
  })
}

describe('el espejo frena si y sólo si la base rechazó', () => {
  it.each(Object.entries(VEHICLE_OF_CASE))('%s (%s)', (label, vehicle) => {
    const db = probe.vehicleMoves.byCase[label]!
    const mirror = mirrorReason(vehicle)
    expect(
      mirror != null,
      `${label}: espejo=${mirror} base=${db.message}`,
    ).toBe(db.sqlstate != null)
    if (db.sqlstate != null) {
      // El motivo es el mismo texto: el espejo lo trae de la base, no lo redacta.
      const reason = mirror!.replace(/^Falta: /, '')
      expect(db.message).toBe(
        `Faltan esperas obligatorias para "Sonda E2 V entregado": ${reason}`,
      )
    }
  })

  it('cubre todos los casos de la sonda, ninguno de más ni de menos', () => {
    expect(Object.keys(VEHICLE_OF_CASE).sort()).toEqual(
      Object.keys(probe.vehicleMoves.byCase).sort(),
    )
  })

  it('un vehículo sin ninguna espera que aplique ni trae fila (el espejo lo lee como «sin esperas»)', () => {
    for (const label of [
      'sin proyecto',
      'proyecto cerrado',
      'sólo sobrantes',
      'proyecto sin repuestos',
    ]) {
      expect(factsOf(VEHICLE_OF_CASE[label]!), label).toBeUndefined()
    }
  })

  it('«todos llegaron» y «llegó y perdido» traen fila pero no frenan: pending = 0', () => {
    for (const label of ['todos llegaron', 'llegó y perdido']) {
      const facts = factsOf(VEHICLE_OF_CASE[label]!)!
      expect(facts).toHaveLength(1)
      expect(facts[0]!.pending, label).toBe(0)
    }
  })

  it('el prefijo que TypeScript usa para reconocer una espera en la bandeja es el de la etiqueta real de la base', () => {
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) {
      expect(r.label.startsWith(PARTS_WAIT_LABEL_PREFIX), r.label).toBe(true)
      expect(isPartsWaitLabel(r.label)).toBe(true)
    }
    for (const reasons of Object.values(probe.readers.inbox)) {
      for (const label of reasons.missing) {
        expect(isPartsWaitLabel(label), label).toBe(true)
      }
    }
    // Un documento o un dato no se confunde con una espera.
    expect(isPartsWaitLabel('Naviera')).toBe(false)
    expect(isPartsWaitLabel('Sonda E2 documento')).toBe(false)
  })

  it('la bandeja trae el MISMO texto que el espejo para cada vehículo bloqueado', () => {
    for (const [vehicle, reasons] of Object.entries(probe.readers.inbox)) {
      const mirror = mirrorReason(vehicle)
      expect(reasons.isBlocked, vehicle).toBe(mirror != null)
      if (mirror != null) {
        expect(reasons.missing, vehicle).toEqual([
          mirror.replace(/^Falta: /, ''),
        ])
      }
    }
  })
})
