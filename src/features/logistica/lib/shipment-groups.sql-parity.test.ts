import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  sqlFunction,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'
import { SHIPMENT_GROUP_TRANSPORT_FIELDS } from './shipment-group-transport'

/**
 * El paso de Embarques de `docs/auditoria-coherencia.md` (H4–H7, migración `20261005140000`; el
 * valor de `log_action` en la `20261005130000`, sola por el 55P04): `/logistica/embarques` deja de
 * ser la entidad `shipments` y pasa a ser una VISTA sobre `vehicle_transport`, agrupada por la
 * referencia de embarque.
 *
 *  - **`vehicle_shipment_groups`**: la hoja, gemela de `china_container_groups`, `INVOKER`.
 *  - **`set_vehicle_shipment_transport`**: el transporte del embarque entero, todo o nada, gemela de
 *    `set_china_container_transport`, con H9 desde el nacimiento y el candado de «quien escribe
 *    también tiene que ver».
 *  - **`shipments` y `shipment_vehicles` congeladas**: sin políticas de escritura.
 *
 * Lee el catálogo congelado; la conducta (rechazos por la API, H2 y H9 saltados) la mide la
 * sección F39 de `pnpm verify:leaks`, y el recorrido de pantalla `e2e/embarques-grupo.spec.ts`.
 */

const MIGRATION = '20261005140000_shipment_groups_over_transport.sql'
const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, MIGRATION),
  'utf8',
)

/** El texto sin comentarios de línea ni espacios repetidos, para comparar sentencias. */
function normalize(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

describe('vehicle_shipment_groups (la hoja de embarques)', () => {
  it('SECURITY INVOKER con search_path fijo: manda la RLS de vehicle_transport y vehicles', () => {
    const { src, securityDefiner, config } = sqlFunction(
      'vehicle_shipment_groups',
    )
    expect(securityDefiner).toBe(false)
    expect(config).toContain('search_path=public')
    expect(src).toContain('assert_authenticated')
  })

  it('agrupa por la referencia de embarque recortada y sin mayúsculas, y deja afuera la papelera', () => {
    const src = normalize(sqlFunction('vehicle_shipment_groups').src)
    expect(src).toContain('lower(btrim(vt.booking_reference)) as grp')
    expect(src).toContain("nullif(btrim(vt.booking_reference), '') is not null")
    expect(src).toContain('v.deleted_at is null')
  })

  it('«en curso» es fase no final: lo que cuenta editable_count y la clave del PT409', () => {
    const src = normalize(sqlFunction('vehicle_shipment_groups').src)
    expect(src).toContain('(count(*) filter (where not t.is_final))::integer')
    expect(src).toContain('max(t.updated_at) filter (where not t.is_final)')
  })
})

describe('set_vehicle_shipment_transport (el transporte del embarque entero)', () => {
  const fn = sqlFunction('set_vehicle_shipment_transport')
  const src = normalize(fn.src)

  it('SECURITY DEFINER con search_path fijo; sesión, bloqueo y luego logistics.transport.write', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const blocked = src.indexOf('assert_not_blocked')
    const key = src.indexOf("has_permission('logistics.transport.write')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(key).toBeGreaterThan(blocked)
  })

  it('acepta sólo naviera, puertos y fechas —las claves que manda la pantalla—: ni la referencia ni el contenedor', () => {
    expect(src).toContain(
      "array[ 'carrier_company_id', 'origin_port_id', 'destination_port_id', 'departed_at', 'eta']",
    )
    expect(SHIPMENT_GROUP_TRANSPORT_FIELDS.map((f) => f.key)).toEqual([
      'carrier_company_id',
      'origin_port_id',
      'destination_port_id',
      'departed_at',
      'eta',
    ])
    // Lo que se escribe es exactamente eso: la referencia y el contenedor no aparecen en el UPDATE.
    const update = src.slice(
      src.indexOf('update public.vehicle_transport'),
      src.indexOf('where vehicle_id = r.vehicle_id'),
    )
    expect(update).not.toMatch(/booking_reference|container_number|notes/)
  })

  it('el grupo son los vehículos VIVOS y en curso con esa referencia, en las cuatro lecturas', () => {
    const groupFilter = 'where lower(btrim(vt.booking_reference)) = v_norm'
    expect(src.split(groupFilter).length - 1).toBe(4)
    expect(src.split('and v.deleted_at is null').length - 1).toBe(4)
    expect(src.split('and not s.is_final').length - 1).toBe(4)
  })

  it('quien escribe tiene que ver TODOS los vehículos en curso (42501), antes del PT409', () => {
    const hidden = src.indexOf('not public.can_access_vehicle_logistics(v.id)')
    const reject = src.indexOf("using errcode = '42501'", hidden)
    const stale = src.indexOf("errcode = 'pt409'")
    expect(hidden).toBeGreaterThan(0)
    expect(reject).toBeGreaterThan(hidden)
    expect(stale).toBeGreaterThan(reject)
  })

  it('PT409 (nunca 40001) si el grupo cambió, comparado con los candados de fila tomados', () => {
    const locks = src.indexOf('for update of vt')
    const stale = src.indexOf('v_max is distinct from p_expected_updated_at')
    expect(locks).toBeGreaterThan(0)
    expect(stale).toBeGreaterThan(locks)
    expect(src).not.toContain('40001')
  })

  it('H9: un vehículo en curso en una fase sin la marca rechaza el cambio entero, antes de escribir', () => {
    const h9 = src.indexOf('and not s.allows_container_assignment')
    const reject = src.indexOf("using errcode = '23514'", h9)
    const loop = src.indexOf('for r in')
    expect(h9).toBeGreaterThan(src.indexOf('v_max is distinct from'))
    expect(reject).toBeGreaterThan(h9)
    expect(loop).toBeGreaterThan(reject)
  })

  it('H2 lo hacen cumplir los triggers de vehicle_transport: la función escribe con un UPDATE, sin saltearlos', () => {
    expect(src).toContain('update public.vehicle_transport')
    expect(src).not.toMatch(/session_replication_role|disable trigger/)
  })

  it('una fila de auditoría por vehículo escrito, con la acción propia', () => {
    expect(src).toContain(
      "('vehicle_shipment_transport_updated', auth.uid(), 'vehicle_transport', r.vehicle_id,",
    )
  })
})

describe('shipments y shipment_vehicles: congeladas', () => {
  it('sólo les quedan políticas de LECTURA (y la RESTRICTIVE de la papelera)', () => {
    expect(
      tablePolicies('shipments').map((p) => `${p.command} ${p.permissive}`),
    ).toEqual(['SELECT PERMISSIVE'])
    expect(
      tablePolicies('shipment_vehicles')
        .map((p) => `${p.command} ${p.permissive}`)
        .sort(),
    ).toEqual(['SELECT PERMISSIVE', 'SELECT RESTRICTIVE'])
  })

  it('la migración revoca las escrituras a authenticated Y a service_role, en las dos tablas', () => {
    const text = normalize(migrationText)
    for (const table of ['shipments', 'shipment_vehicles']) {
      for (const role of ['authenticated', 'service_role']) {
        expect(text).toContain(
          `revoke insert, update, delete, truncate, references, trigger on table "public"."${table}" from "${role}";`,
        )
      }
    }
    // Los datos no se borran.
    expect(text).not.toMatch(/delete from "?public"?\."?shipment/)
    expect(text).not.toMatch(/drop table/)
  })
})

describe('China: la referencia también la gobierna la marca de H9', () => {
  it('el trigger compara la referencia de antes con la de después, como el contenedor', () => {
    const { src } = sqlFunction('china_unit_container_window')
    expect(normalize(src)).toContain(
      'v_verb := public._container_window_verb(v_old_b, v_new_b);',
    )
  })

  it('set_china_container_transport no se redefine en este paso: ya rechaza el contenedor entero', () => {
    expect(migrationText).not.toMatch(
      /FUNCTION\s+"?public"?\."?set_china_container_transport/,
    )
  })
})
