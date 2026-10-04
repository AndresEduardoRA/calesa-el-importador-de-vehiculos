import { describe, expect, it } from 'vitest'
import { CHINA_FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'
import { EMPTY_TRANSPORT, type ChinaRequirement } from '../types'
import {
  blockingMissing,
  checkEntering,
  describeMissing,
  isUnitFieldSet,
  type UnitFacts,
} from './unit-requirements'

/**
 * Lo que una fase pide para entrar, anticipado en el cliente. Es el ESPEJO de
 * `_china_unit_field_is_set` (la base manda): el mismo criterio de «cargado» —no nulo y, si es
 * texto, no en blanco— y una clave que no existe da `false`.
 */

const KEYS = new Set(CHINA_FLOW_FIELDS.map((f) => f.fieldKey))

const EMPTY: UnitFacts = { vin: null, transport: EMPTY_TRANSPORT }

function full(): UnitFacts {
  return {
    vin: 'LSVAA1234',
    transport: {
      carrierId: 'c',
      carrierName: 'Naviera',
      originPortId: 'po',
      originPortName: 'Shanghai',
      destinationPortId: 'pd',
      destinationPortName: 'Arica',
      container: 'MSKU1234567',
      booking: 'BK-1',
      departedAt: '2026-10-01',
      eta: '2026-11-15',
      notes: null,
    },
  }
}

function req(
  id: string,
  stateId: string,
  fieldKey: string,
  isBlocking = true,
): ChinaRequirement {
  return {
    id,
    stateId,
    kind: 'field',
    fieldKey,
    waitPartStateId: null,
    isBlocking,
  }
}

describe('isUnitFieldSet (espejo de _china_unit_field_is_set)', () => {
  it('cada clave del catálogo `unit.*` tiene su rama: vacía da false, cargada da true', () => {
    for (const { fieldKey } of CHINA_FLOW_FIELDS) {
      expect(isUnitFieldSet(fieldKey, EMPTY), `${fieldKey} vacía`).toBe(false)
      expect(isUnitFieldSet(fieldKey, full()), `${fieldKey} cargada`).toBe(true)
    }
  })

  it('un texto en blanco es un dato sin cargar', () => {
    const facts = full()
    facts.vin = '   '
    facts.transport = { ...facts.transport, container: '', booking: '\t' }
    expect(isUnitFieldSet('unit.vin', facts)).toBe(false)
    expect(isUnitFieldSet('unit.container_number', facts)).toBe(false)
    expect(isUnitFieldSet('unit.booking_reference', facts)).toBe(false)
  })

  it('una FK que quedó en NULL (la naviera o el puerto se borraron) deja el dato sin cargar', () => {
    const facts = full()
    facts.transport = {
      ...facts.transport,
      carrierId: null,
      originPortId: null,
    }
    expect(isUnitFieldSet('unit.carrier', facts)).toBe(false)
    expect(isUnitFieldSet('unit.origin_port', facts)).toBe(false)
  })

  it('una clave que no existe da false', () => {
    expect(isUnitFieldSet('unit.nope', full())).toBe(false)
    expect(isUnitFieldSet('transport.carrier', full())).toBe(false)
  })
})

describe('checkEntering', () => {
  it('lista sólo lo que pide ESA fase, lo que bloquea primero', () => {
    const checks = checkEntering(
      's1',
      [
        req('r1', 's1', 'unit.eta', false),
        req('r2', 's1', 'unit.vin', true),
        req('r3', 's2', 'unit.container_number', true),
      ],
      EMPTY,
      [],
      KEYS,
    )
    expect(checks.map((c) => [c.label, c.blocking, c.met])).toEqual([
      ['VIN', true, false],
      ['Llegada estimada', false, false],
    ])
  })

  it('un dato que ya está cargado figura como cumplido', () => {
    const checks = checkEntering(
      's1',
      [req('r', 's1', 'unit.vin')],
      { ...EMPTY, vin: 'X' },
      [],
      KEYS,
    )
    expect(checks[0]?.met).toBe(true)
    expect(blockingMissing(checks)).toEqual([])
  })

  it('una clave que ya no está en el catálogo no bloquea ni se lista (la base tampoco la evalúa)', () => {
    expect(
      checkEntering('s1', [req('r', 's1', 'unit.vieja')], EMPTY, [], KEYS),
    ).toEqual([])
  })

  it('una espera sin fila en china_unit_waits se cumple; con pendientes frena y dice los números', () => {
    const wait: ChinaRequirement = {
      id: 'w',
      stateId: 's1',
      kind: 'wait',
      fieldKey: null,
      waitPartStateId: 'p1',
      isBlocking: true,
    }
    expect(checkEntering('s1', [wait], EMPTY, [], KEYS)[0]?.met).toBe(true)
    const pending = checkEntering(
      's1',
      [wait],
      EMPTY,
      [
        {
          requirementId: 'w',
          stateId: 's1',
          isBlocking: true,
          pending: 2,
          label: 'Repuestos en «Instalado» (llegaron 1 de 3)',
        },
      ],
      KEYS,
    )
    expect(pending[0]).toMatchObject({
      met: false,
      blocking: true,
      detail: 'Repuestos en «Instalado» (llegaron 1 de 3)',
    })
  })
})

describe('describeMissing', () => {
  it('«Falta: VIN, Contenedor» con los que bloquean y faltan; null si nada bloquea', () => {
    const checks = checkEntering(
      's1',
      [
        req('a', 's1', 'unit.vin'),
        req('b', 's1', 'unit.container_number'),
        req('c', 's1', 'unit.eta', false),
      ],
      EMPTY,
      [],
      KEYS,
    )
    expect(describeMissing(checks)).toBe('Falta: Contenedor, VIN')
    expect(
      describeMissing(
        checkEntering(
          's1',
          [req('c', 's1', 'unit.eta', false)],
          EMPTY,
          [],
          KEYS,
        ),
      ),
    ).toBeNull()
  })
})
