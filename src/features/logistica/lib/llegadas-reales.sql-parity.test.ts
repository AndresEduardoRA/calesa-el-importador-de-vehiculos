import { describe, expect, it } from 'vitest'

import {
  historyFiles,
  llegadasRealesProbe,
  readMigration,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import { FLOW_FIELDS } from '@/features/configuracion/lib/flow-fields'

/**
 * Paso 1 de «chapería, llegadas y vencimientos» (docs/DECISIONES.md, 2026-10-08): las dos fechas
 * REALES de `vehicle_transport` (`chile_arrived_at`, `workshop_arrived_at`).
 *
 * Tres redes en una:
 *
 *  1. LA CONDUCTA (`test/sql-parity/llegadas-reales-probe.ts`): el trigger de fechas, la edición en
 *     grupo, el evaluador y el cambio de fase, medidos contra la base dentro de un `BEGIN …
 *     ROLLBACK`. Es lo que prueba que «hoy sí, mañana no» y «el orden inverso se rechaza» valen
 *     también por la API.
 *  2. LA FORMA: el texto del trigger (hora de La Paz, nunca la del servidor), que el evaluador lea
 *     el alias `vt` y no `v`, y que cada `CREATE` de la migración lleve su `REVOKE` a `anon`.
 *  3. LO QUE NO SE TOCA: `change_vehicle_state` y `set_vehicle_shipment_transport` conservan el
 *     cuerpo de antes (la migración ni las nombra como definición).
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = llegadasRealesProbe()
const FILE = '20261008110000_llegadas_reales.sql'
const migration = readMigration(FILE)

const OK = { sqlstate: null, message: null }

describe('las columnas', () => {
  it('son date, nullable, y los vehículos que ya tenían transporte no ganan ninguna llegada', () => {
    expect(probe.columns).toEqual({
      chile_arrived_at: { type: 'date', nullable: true },
      workshop_arrived_at: { type: 'date', nullable: true },
    })
    expect(probe.newColumnsStartNull).toBe(true)
  })

  it('no hay backfill: la migración no lee el historial de fases', () => {
    const code = migration.replace(/^--.*$/gm, '')
    expect(code).not.toMatch(/vehicle_state_history/)
    expect(code).not.toMatch(/\bUPDATE\s+public\.vehicle_transport\b/i)
  })
})

describe('el trigger vehicle_transport_real_dates_guard', () => {
  it('llegada a Chile anterior a la salida: 23514 con las dos fechas en dd/mm/aaaa', () => {
    expect(probe.chileBeforeDeparture).toEqual({
      sqlstate: '23514',
      message:
        'La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026). Corregí la que esté mal. Vehículo: «Sonda LR uno» (lote SONDALR1TAG).',
    })
    // El mismo día de la salida sí.
    expect(probe.chileSameDayAsDeparture).toEqual(OK)
  })

  it('llegada al chapista anterior a la de Chile: 23514 con las dos fechas', () => {
    expect(probe.workshopBeforeChile).toEqual({
      sqlstate: '23514',
      message:
        'La llegada al chapista (05/10/2026) no puede ser anterior a la llegada a Chile (06/10/2026). Corregí la que esté mal. Vehículo: «Sonda LR uno» (lote SONDALR1TAG).',
    })
    expect(probe.workshopSameDayAsChile).toEqual(OK)
  })

  it('una llegada a Chile con la salida vacía se permite (y la del chapista sin la de Chile)', () => {
    expect(probe.chileWithoutDeparture).toEqual(OK)
    expect(probe.workshopWithoutChile).toEqual(OK)
  })

  it('el borde de hoy en La Paz: hoy sí, mañana no, para las dos', () => {
    expect(probe.chileToday).toEqual(OK)
    expect(probe.workshopToday).toEqual(OK)
    expect(probe.chileTomorrow).toEqual({
      sqlstate: '23514',
      message: expect.stringContaining(
        'no puede ser posterior a hoy (HOY)',
      ) as string,
    })
    expect(probe.chileTomorrow.message).toMatch(
      /^La llegada a Chile \(MAÑANA\) no puede ser posterior a hoy \(HOY\)\. Para lo que viene está la llegada estimada\. Vehículo: «Sonda LR uno» \(lote SONDALR1TAG\)\.$/,
    )
    expect(probe.workshopTomorrow.sqlstate).toBe('23514')
    expect(probe.workshopTomorrow.message).toMatch(
      /^La llegada al chapista \(MAÑANA\) no puede ser posterior a hoy \(HOY\)\./,
    )
  })

  it('«hoy» es la fecha de La Paz y no la del servidor (UTC)', () => {
    const { src, securityDefiner, config } = sqlFunction(
      'vehicle_transport_real_dates_guard',
    )
    expect(src).toContain("(now() at time zone 'America/La_Paz')::date")
    expect(src).not.toMatch(/current_date|\bnow\(\)::date|current_timestamp/i)
    // SECURITY INVOKER: nombra el vehículo con la RLS de quien escribe, y no suma un lector DEFINER
    // de la raíz `vehicles` (test/sql-parity/trash-readers.ts). search_path fijo.
    expect(securityDefiner).toBe(false)
    expect(config).toEqual(['search_path=public'])
  })

  it('el mismo rechazo por INSERT … ON CONFLICT DO UPDATE (lo que hace «Guardar» en la tarjeta)', () => {
    expect(probe.upsertChileBeforeDeparture.sqlstate).toBe('23514')
  })

  it('una salida posterior a una llegada ya cargada se rechaza; igual o anterior pasa', () => {
    expect(probe.laterDepartureAfterChile.sqlstate).toBe('23514')
    expect(probe.laterDepartureAfterChile.message).toContain(
      'La llegada a Chile (06/10/2026) no puede ser anterior a la salida (07/10/2026)',
    )
    expect(probe.earlierDepartureAfterChile).toEqual(OK)
  })

  it('vaciar una llegada o tocar otra columna no lo rechaza el trigger', () => {
    expect(probe.clearArrivals).toEqual(OK)
    expect(probe.unrelatedUpdate).toEqual(OK)
  })

  it('es un BEFORE INSERT OR UPDATE por fila sobre vehicle_transport', () => {
    expect(sqlTrigger('trg_vehicle_transport_real_dates')).toEqual({
      table: 'vehicle_transport',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'vehicle_transport_real_dates_guard',
      enabled: true,
    })
  })
})

describe('la edición en grupo (set_vehicle_shipment_transport)', () => {
  it('una salida posterior a la llegada ya cargada de un vehículo rechaza la sentencia entera, nombrándolo', () => {
    expect(probe.groupDepartureAfterArrival.sqlstate).toBe('23514')
    expect(probe.groupDepartureAfterArrival.message).toContain(
      'La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026)',
    )
    expect(probe.groupDepartureAfterArrival.message).toContain(
      '«Sonda LR grupo uno» (lote SONDALRG1TAG)',
    )
    expect(probe.groupDepartureAfterArrivalWroteNothing).toBe(true)
  })

  it('una salida anterior a la llegada pasa', () => {
    expect(probe.groupDepartureBeforeArrival).toEqual(OK)
  })

  it('la lista blanca no aprendió las llegadas: otra clave es 22023', () => {
    expect(probe.groupPatchWithArrival.sqlstate).toBe('22023')
    expect(probe.groupPatchWithArrival.message).toContain('chile_arrived_at')
  })
})

describe('el catálogo de datos y su evaluador', () => {
  it('las dos claves y sus etiquetas, iguales a FLOW_FIELDS', () => {
    const fromTs = FLOW_FIELDS.filter((f) =>
      f.fieldKey.endsWith('_arrived_at'),
    ).map((f) => ({ fieldKey: f.fieldKey, label: f.label }))
    expect(probe.catalog).toEqual([
      { fieldKey: 'transport.chile_arrived_at', label: 'Llegada a Chile' },
      {
        fieldKey: 'transport.workshop_arrived_at',
        label: 'Llegada al chapista',
      },
    ])
    expect(fromTs).toEqual(probe.catalog)
  })

  it('el evaluador lee vt (vehicle_transport), no v (vehicles): la lista UPDATE OF de la permanencia no cambia', () => {
    const { src } = sqlFunction('_vehicle_field_is_set')
    expect(src).toMatch(
      /WHEN 'transport\.chile_arrived_at'\s+THEN vt\.chile_arrived_at IS NOT NULL/,
    )
    expect(src).toMatch(
      /WHEN 'transport\.workshop_arrived_at'\s+THEN vt\.workshop_arrived_at IS NOT NULL/,
    )
    expect(src).not.toMatch(/\bv\.(chile|workshop)_arrived_at/)
  })

  it('cargada da true, vacía false, y sin fila de transporte las dos dan false', () => {
    expect(probe.fieldIsSet.v2Empty).toEqual({ chile: false, workshop: false })
    expect(probe.fieldIsSet.v2Loaded).toEqual({ chile: true, workshop: false })
    expect(probe.fieldIsSet.noTransportRow).toEqual({
      chile: false,
      workshop: false,
    })
    expect(probe.fieldIsSet.unknownKey).toBe(false)
  })
})

describe('una fase que las pide como requisito de dato', () => {
  it('el trigger de forma acepta la clave nueva', () => {
    expect(probe.requirementShape).toEqual(OK)
  })

  it('frena con el mensaje de siempre y se cumple al cargarla', () => {
    expect(probe.moveBlockedChile).toEqual({
      sqlstate: expect.any(String) as string,
      message:
        'Faltan datos obligatorios para "Sonda LR Chile": Llegada a Chile',
    })
    expect(probe.moveBlockedWorkshop.message).toBe(
      'Faltan datos obligatorios para "Sonda LR Chaperio": Llegada al chapista',
    )
    expect(probe.moveBlockedNoTransportRow.message).toBe(
      'Faltan datos obligatorios para "Sonda LR Chile": Llegada a Chile',
    )
    expect(probe.moveAfterLoading).toEqual(OK)
  })

  it('con la fase actual pidiéndola, vaciarla lo impide la permanencia (H2) sin código nuevo; cambiarla no', () => {
    expect(probe.clearWhatThePhaseAsks.sqlstate).not.toBeNull()
    expect(probe.clearWhatThePhaseAsks.message).toContain('Sonda LR Chile')
    expect(probe.clearWhatThePhaseAsks.message).toContain('Llegada a Chile')
    expect(probe.clearWhatThePhaseAsks.message).toContain(
      'no se puede dejar vacío',
    )
    expect(probe.changeWhatThePhaseAsks).toEqual(OK)
  })
})

describe('la migración', () => {
  it('va justo después de S1 y en un solo BEGIN … COMMIT', () => {
    // Era «es la última»: dejó de serlo con el paso 2 (20261008120000_chaperia.sql). Lo que importa
    // es el orden respecto de S1, no que no venga nada después.
    const files = historyFiles()
    expect(files.indexOf(FILE)).toBeGreaterThan(-1)
    expect(files[files.indexOf(FILE) - 1]).toBe(
      '20261008100000_vehicle_notes.sql',
    )
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('cada función que crea o reemplaza repite su REVOKE a PUBLIC y a anon, estático y con firma', () => {
    const signatures = [
      'public.vehicle_transport_real_dates_guard()',
      'public._vehicle_state_requirement_fields()',
      'public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text)',
    ]
    const defined = [
      ...migration.matchAll(
        /^CREATE (?:OR REPLACE )?FUNCTION (public\.[a-z_]+)\(/gm,
      ),
    ].map((m) => m[1])
    expect(defined).toEqual([
      'public.vehicle_transport_real_dates_guard',
      'public._vehicle_state_requirement_fields',
      'public._vehicle_field_is_set',
    ])
    for (const sig of signatures) {
      expect(migration).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
      expect(migration).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM anon;`)
    }
    expect(migration).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('NO redefine change_vehicle_state ni set_vehicle_shipment_transport', () => {
    const code = migration.replace(/^--.*$/gm, '')
    expect(code).not.toMatch(/FUNCTION\s+"?public"?\."?change_vehicle_state/i)
    expect(code).not.toMatch(
      /FUNCTION\s+"?public"?\."?set_vehicle_shipment_transport/i,
    )
    // Y no está entre las que la redefinen: después de S1, sólo la del umbral por requisito (paso 3a),
    // que parte del cuerpo de S1 (umbral-por-requisito.sql-parity.test.ts), y la del documento vencido
    // (paso 4), que parte del del 3a (documentos-vencidos.sql-parity.test.ts).
    const definers = historyFiles().filter((f) =>
      /CREATE OR REPLACE FUNCTION "public"\."change_vehicle_state"\(/.test(
        readMigration(f),
      ),
    )
    expect(definers).not.toContain(FILE)
    expect(definers.slice(-3)).toEqual([
      '20261008100000_vehicle_notes.sql',
      '20261008130000_umbral_por_requisito.sql',
      '20261008150000_documentos_vencidos.sql',
    ])
  })

  it('la cabecera trae la consulta de solo lectura para producción', () => {
    expect(migration).toMatch(/SELECT count\(\*\) AS salidas_en_el_futuro/)
    expect(migration).toMatch(
      /departed_at > \(now\(\) AT TIME ZONE 'America\/La_Paz'\)::date/,
    )
  })
})
