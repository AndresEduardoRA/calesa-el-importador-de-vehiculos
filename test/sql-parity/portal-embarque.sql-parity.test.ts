import { describe, expect, it } from 'vitest'

import {
  functionsMentioning,
  portalEmbarqueProbe,
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
  trashReaders,
} from './catalog'

/**
 * H19 (docs/auditoria-coherencia.md; migración 20261005210000): el bloque «Embarque» del portal del
 * cliente sale del transporte del vehículo y de la fase de llegada para el cliente, no del embarque
 * congelado; y el Dashboard dejó de leerlo. Lo fija la sonda `portal-embarque-probe.ts` (antes y
 * después en los tres casos de la auditoría) y el catálogo.
 *
 * El contrato con elimportador-web no cambia: `estado`, `zarpe`, `eta`, `arribo`, todos texto. Las
 * frases son las que arma `bloque-embarque-aduana.tsx` del sitio; los números, días desde hoy.
 */

const probe = portalEmbarqueProbe()

describe('H19 — el bloque «Embarque», antes y después', () => {
  it('1. congelado en tránsito que ya llegó: antes «Llegada estimada» vieja, después «Llegó» con la fecha de la fase', () => {
    const c = probe.cases.frozenArrived
    expect(c.before).toEqual({
      frase: 'salio_eta',
      estado: 'in_transit',
      zarpe: -20,
      eta: -2,
      arribo: null,
    })
    expect(c.after).toEqual({
      frase: 'llego',
      estado: 'arrived',
      zarpe: -20,
      eta: -2,
      arribo: -3,
    })
  })

  it('1. congelado en tránsito con la llegada estimada editada desde el grupo: la edición llega al cliente', () => {
    const c = probe.cases.frozenEdited
    expect(c.before?.eta).toBe(-2)
    expect(c.after).toEqual({
      frase: 'salio_eta',
      estado: 'in_transit',
      zarpe: -20,
      eta: 5,
      arribo: null,
    })
  })

  it('2. sacado del grupo (referencia vaciada): antes seguía el bloque congelado, después no hay bloque', () => {
    const c = probe.cases.removedFromGroup
    expect(c.before).not.toBeNull()
    expect(c.after).toBeNull()
    expect(c.afterNoRule).toBeNull()
  })

  it('3. entrado a un embarque después del congelamiento: antes sin bloque, después con sus fechas', () => {
    expect(probe.cases.enteredAfter.before).toBeNull()
    expect(probe.cases.enteredAfter.after).toEqual({
      frase: 'salio_eta',
      estado: 'planned',
      zarpe: 3,
      eta: 30,
      arribo: null,
    })
    expect(probe.cases.enteredNoDates.before).toBeNull()
    expect(probe.cases.enteredNoDates.after).toEqual({
      frase: 'preparacion',
      estado: 'planned',
      zarpe: null,
      eta: null,
      arribo: null,
    })
  })

  it('pasó la fase de llegada sin pisarla, o terminó en una final sin pisarla: sin bloque (no se inventa una fecha)', () => {
    expect(probe.cases.passed.after).toBeNull()
    expect(probe.cases.ended.after).toBeNull()
  })

  it('sin regla nadie «llegó»: zarpe y eta del transporte, y los que pasaron o terminaron vuelven a tener bloque', () => {
    expect(probe.cases.frozenArrived.afterNoRule).toEqual({
      frase: 'salio_eta',
      estado: 'in_transit',
      zarpe: -20,
      eta: -2,
      arribo: null,
    })
    expect(probe.cases.passed.afterNoRule?.frase).toBe('salio_eta')
    expect(probe.cases.ended.afterNoRule?.frase).toBe('salio_eta')
    for (const c of Object.values(probe.cases)) {
      expect(c.afterNoRule?.arribo ?? null).toBeNull()
      expect(c.afterNoRule?.estado).not.toBe('arrived')
    }
  })
})

describe('H19 — el portal no muestra nada que antes no mostrara', () => {
  it('las claves de cada vehículo son las de siempre (todo el seed más la sonda)', () => {
    expect(probe.vehicleKeys).toEqual([
      'aduana',
      'anio',
      'color',
      'documentos',
      'embarque',
      'fase',
      'id',
      'imagenes',
      'linea_tiempo',
      'lote',
      'notas',
      'pagos',
      'titulo',
      'ubicacion',
      'vin_parcial',
    ])
  })

  it('el bloque «Embarque» tiene exactamente los cuatro campos del contrato: sin referencia, contenedor, naviera ni puertos', () => {
    expect(probe.embarqueKeys).toEqual(['arribo', 'estado', 'eta', 'zarpe'])
  })

  it('el portal ya no nombra el embarque congelado y sí el transporte', () => {
    const tables = trashReaders()['web.portal_snapshot']?.tables ?? []
    expect(tables).not.toContain('shipment_vehicles')
    expect(tables).toContain('vehicle_transport')
  })
})

describe('H19 — la regla «Para el cliente, el vehículo llegó al entrar a: [fase]»', () => {
  const { rule } = probe

  it('sólo la escribe quien configura el flujo USA, sólo en USA y sólo con una fase activa', () => {
    expect(rule.advisorNoKey.sqlstate).toBe('42501')
    expect(rule.china.sqlstate).toBe('22023')
    expect(rule.retiredState.sqlstate).toBe('22023')
    expect(rule.missingState.sqlstate).toBe('22023')
  })

  it('conflicto de edición = PT409; elegir la misma fase no escribe ni audita', () => {
    expect(rule.staleExpected.sqlstate).toBe('PT409')
    expect(rule.idempotent.sqlstate).toBeNull()
    expect(rule.idempotent.read).toEqual({ newAudits: 0 })
  })

  it('se audita como flow_settings_updated, con la fase por nombre', () => {
    expect(rule.setAudit).toEqual({
      action: 'flow_settings_updated',
      oldEmpty: true,
      newNamesPhase: true,
    })
  })

  it('jubilar la fase vacía la regla y lo audita', () => {
    expect(rule.retire).toEqual({ cleared: true, audited: true })
  })

  it('anon no la ejecuta; authenticated sí (la puerta la cierra la clave)', () => {
    expect(rule.acl).toEqual({ anon: false, authenticated: true })
  })

  it('la base la guarda sólo para USA y la vacía al jubilar la fase', () => {
    expect(
      sqlCheckConstraint('flow_settings_client_arrival_usa_chk').definition,
    ).toContain("flow_key = 'usa'::text")
    const trg = sqlTrigger('trg_vehicle_states_client_arrival_retired')
    expect(trg.table).toBe('vehicle_states')
    expect(trg.timing).toBe('AFTER')
    expect(trg.events).toEqual(['UPDATE'])
    expect(trg.execFunction).toBe('clear_client_arrival_on_retire')
    expect(sqlFunction('set_flow_client_arrival').securityDefiner).toBe(true)
    expect(sqlFunction('clear_client_arrival_on_retire').securityDefiner).toBe(
      true,
    )
  })
})

describe('H19 — quién sigue leyendo el embarque congelado', () => {
  it('el Dashboard no lee shipments ni declaraciones: sólo estado, fase y documentos', () => {
    const src = sqlFunction('logistics_admin_operations_facts').src
    expect(src).not.toMatch(/shipment/)
    expect(src).not.toMatch(/declaration/)
  })

  it('en public, sólo la purga de la papelera nombra shipment_vehicles (borra las filas del vehículo)', () => {
    expect(functionsMentioning('shipment_vehicles')).toEqual([
      '_trash_purge_one',
    ])
  })
})
