import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  chinaContainersProbe,
  migrationFiles,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * C4 de `docs/flujos-por-origen.md` (§2.3, §12): los contenedores de China, en dos funciones
 * ADITIVAS (migración `20261004120000_china_containers.sql`; el valor de `log_action` en la
 * `20261004110000`, sola por el 55P04):
 *
 *  - **`china_container_groups`**: la hoja de contenedores, gemela de `part_container_groups`.
 *  - **`set_china_container_transport`**: editar el transporte de un contenedor lo cambia en todas
 *    sus unidades en curso, deja una fila de auditoría por unidad y, si una cambió mientras tanto,
 *    da `PT409` sin escribir ninguna.
 *
 * «Marcar llegó» no necesita función nueva: es `change_china_units_state` (C2), unidad por unidad,
 * y acá se fija que dice por qué no movió cada una, con el motivo de la base.
 *
 * Lee el catálogo congelado y la sonda `china-containers-probe.ts`; no necesita la base levantada.
 * La condición de carrera de verdad (dos sesiones) la prueba la e2e: dentro de una transacción
 * `now()` no avanza, y la sonda simula «alguien tocó una unidad» con el disparador apagado.
 */

const probe = chinaContainersProbe()
const facts = probe.facts as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function call(name: string) {
  const outcome = probe.cases[name]
  if (outcome == null) {
    throw new Error(`La sonda no tiene el caso «${name}»`)
  }
  return outcome
}

const NO_UNITS_READ = 'No tenés permiso para ver las unidades China.'
const STALE =
  'El contenedor "SONDAC4-100" cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la hoja para ver cómo quedó.'

// ── china_container_groups ────────────────────────────────────────────────────

describe('china_container_groups (la hoja de contenedores)', () => {
  const groups = facts['groups']

  it('SECURITY INVOKER con search_path fijo; candados de sesión y luego china.unit.read, en el cuerpo', () => {
    const { src, securityDefiner, config } = sqlFunction(
      'china_container_groups',
    )
    expect(securityDefiner).toBe(false)
    expect(groups.invoker).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const read = src.indexOf("has_permission('china.unit.read')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(read).toBeGreaterThan(session)
  })

  it('devuelve las columnas que lee la pantalla, y nada de cliente, VIN ni cotización', () => {
    expect(groups.columns).toEqual([
      'p_state_ids',
      'p_pattern',
      'p_limit',
      'p_offset',
      'container',
      'numbers',
      'unit_count',
      'first_departed',
      'last_departed',
      'first_eta',
      'last_eta',
      'editable_count',
      'last_updated_at',
      // C6 (§2.3): cuántos repuestos viajan con las unidades del contenedor (NULL sin parts.project.read).
      'part_count',
      'total_count',
    ])
    const { src } = sqlFunction('china_container_groups')
    expect(src).not.toMatch(/client_|lead_|\bvin\b|quote_id|model_label/)
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('china_container_groups')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b|catalog_vehicles/)
  })

  it('una fila por contenedor, sin distinguir mayúsculas ni espacios: «SONDAC4-100», « sondac4-100 » y «SondaC4-100» son uno', () => {
    // [contenedor, unidades que muestra, unidades que escribe, primera llegada, última llegada]
    expect(groups.live).toEqual([
      ['sondac4-100', 3, 3, '2026-11-10', '2026-11-12'],
      ['SONDAC4-200', 2, 2, '2026-12-01', '2026-12-05'],
      ['SONDAC4-400', 1, 1, null, null],
    ])
    expect(groups.numbers100).toEqual([
      ' sondac4-100 ',
      'SondaC4-100',
      'SONDAC4-100',
    ])
  })

  it('una unidad sin número de contenedor, en blanco o sin fila de transporte no está en ninguno', () => {
    const all = JSON.stringify(groups.withFinal)
    expect(all).not.toContain('U9')
    expect(
      (groups.withFinal as unknown[][]).reduce(
        (n, g) => n + (g[1] as number),
        0,
      ),
    ).toBe(8)
  })

  it('con las fases pedidas: sin las finales por defecto; con ellas, un contenedor reusado muestra la entregada pero NO la escribe', () => {
    // 100 muestra cuatro (u4 está entregada) y escribe tres; 300 sólo tiene una entregada.
    expect(groups.withFinal).toEqual([
      ['sondac4-100', 4, 3, '2026-02-01', '2026-11-12'],
      ['SONDAC4-300', 1, 0, '2026-03-01', '2026-03-01'],
      ['SONDAC4-200', 2, 2, '2026-12-01', '2026-12-05'],
      ['SONDAC4-400', 1, 1, null, null],
    ])
  })

  it('una fase puntual muestra menos de lo que escribe (editable_count no mira p_state_ids)', () => {
    expect(groups.onlyMid).toEqual([
      ['sondac4-100', 1, 3, '2026-11-12', '2026-11-12'],
      ['SONDAC4-200', 1, 2, '2026-12-05', '2026-12-05'],
    ])
  })

  it('sin fases pedidas (vacío o NULL) no hay contenedores', () => {
    expect(groups.noStates).toEqual([])
    expect(groups.nullStates).toBe(0)
  })

  it('el buscador es un ILIKE sobre el número', () => {
    expect(groups.pattern).toEqual([
      ['SONDAC4-200', 2, 2, '2026-12-01', '2026-12-05'],
    ])
    expect(groups.patternNoMatch).toEqual([])
  })

  it('pagina por contenedor (nunca lo parte), con el total aparte; el límite y el desplazamiento se acotan', () => {
    expect(groups.page1).toHaveLength(2)
    expect(groups.page2).toHaveLength(2)
    expect(groups.pageTotal).toBe(4)
    expect(groups.limitClamped).toBe(1)
    expect(groups.negativeOffset).toBe(4)
  })

  it('last_updated_at es el mayor updated_at de las unidades EN CURSO: es la clave de la edición, y la entregada no cuenta', () => {
    expect(groups.tokenIsMaxOfLive).toBe(true)
    expect(groups.tokenOfOnlyFinal).toBeNull()
  })

  it('quien sólo lee ve lo mismo que el dueño; sin china.unit.read (aun con write o advance solas) da 42501; anon no ejecuta', () => {
    expect(groups.readOnly).toEqual(groups.live)
    for (const name of [
      'groupsNoKey',
      'groupsWriteKeyOnly',
      'groupsAdvanceKeyOnly',
    ]) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message: NO_UNITS_READ,
      })
    }
    expect(call('groupsAnon').sqlstate).toBe('42501')
  })
})

// ── set_china_container_transport ─────────────────────────────────────────────

describe('set_china_container_transport: quién puede', () => {
  it('SECURITY DEFINER con search_path fijo; sesión, bloqueo, china.unit.write y china.unit.read, en ese orden', () => {
    const { src, securityDefiner, config } = sqlFunction(
      'set_china_container_transport',
    )
    expect(securityDefiner).toBe(true)
    expect(config).toContain('search_path=public')
    const session = src.indexOf('assert_authenticated')
    const blocked = src.indexOf('assert_not_blocked')
    const write = src.indexOf("has_permission('china.unit.write')")
    const read = src.indexOf("has_permission('china.unit.read')")
    expect(session).toBeGreaterThanOrEqual(0)
    expect(blocked).toBeGreaterThan(session)
    expect(write).toBeGreaterThan(blocked)
    expect(read).toBeGreaterThan(write)
  })

  it('sin china.unit.write, 42501 (aun con read o advance solas); anon no ejecuta', () => {
    for (const name of ['setNoKey', 'setReadKeyOnly', 'setAdvanceKeyOnly']) {
      expect(call(name), name).toEqual({
        sqlstate: '42501',
        message:
          'No tenés permiso para editar el transporte de las unidades China.',
      })
    }
    expect(call('setAnon').sqlstate).toBe('42501')
  })

  it('con china.unit.write pero SIN leer tampoco: no se edita a ciegas por número de contenedor', () => {
    expect(call('setWriteKeyOnly')).toEqual({
      sqlstate: '42501',
      message:
        'No tenés permiso para ver las unidades China: sin verlas no se editan.',
    })
  })

  it('no nombra tablas de la papelera', () => {
    const { src } = sqlFunction('set_china_container_transport')
    expect(src).not.toMatch(/\bvehicles\b|\bquotes\b|catalog_vehicles/)
  })
})

describe('set_china_container_transport: qué rechaza, y nada se escribe', () => {
  it('un contenedor en blanco, una clave faltante o un cambio vacío o que no es un objeto: 22023', () => {
    expect(call('setBlankContainer')).toEqual({
      sqlstate: '22023',
      message: 'Falta el número de contenedor.',
    })
    expect(call('setNoToken').sqlstate).toBe('22023')
    expect(call('setNoToken').message).toMatch(/^Falta la fecha de la última/)
    for (const name of ['setEmptyPatch', 'setNullPatch', 'setArrayPatch']) {
      expect(call(name), name).toEqual({
        sqlstate: '22023',
        message: 'No hay nada que cambiar: el cambio viene vacío.',
      })
    }
  })

  it('el número, las notas y cualquier otra clave no se cambian por contenedor: 22023 diciendo cuáles se aceptan', () => {
    for (const [name, key] of [
      ['setContainerNumberKey', 'container_number'],
      ['setNotesKey', 'notes'],
      ['setUnitIdKey', 'unit_id'],
    ] as const) {
      const { sqlstate, message } = call(name)
      expect(sqlstate, name).toBe('22023')
      expect(message, name).toContain(`«${key}»`)
      expect(message, name).toContain(
        'carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at, eta',
      )
    }
  })

  it('un id o una fecha que no lo son: 22023', () => {
    for (const name of [
      'setBadUuid',
      'setBadDate',
      'setNumberForDate',
    ] as const) {
      expect(call(name), name).toEqual({
        sqlstate: '22023',
        message:
          'Un valor del cambio no es válido (un id, o una fecha con la forma AAAA-MM-DD).',
      })
    }
  })

  it('una naviera o un puerto que ya no existen: 23503, con un mensaje', () => {
    expect(call('setMissingCarrier')).toEqual({
      sqlstate: '23503',
      message: 'La naviera elegida ya no existe.',
    })
    expect(call('setMissingOriginPort')).toEqual({
      sqlstate: '23503',
      message: 'El puerto de origen elegido ya no existe.',
    })
    expect(call('setMissingDestinationPort')).toEqual({
      sqlstate: '23503',
      message: 'El puerto de destino elegido ya no existe.',
    })
  })

  it('una llegada anterior a la salida en CUALQUIER unidad rechaza todo, y nombra la unidad', () => {
    expect(call('setEtaBeforeDeparture')).toEqual({
      sqlstate: '23514',
      message:
        'La llegada estimada no puede ser anterior a la salida: pasaría en «Sonda C4 U2» (VIN VINC42). No se cambió ninguna unidad.',
    })
    expect(call('setDepartureAfterEta')).toEqual({
      sqlstate: '23514',
      message:
        'La llegada estimada no puede ser anterior a la salida: pasaría en «Sonda C4 U1». No se cambió ninguna unidad.',
    })
  })

  it('una unidad que ya tenía las fechas al revés no frena un cambio que no las toca, pero sí uno que las toca', () => {
    expect(facts['invertedAlready'].bookingOnly).toBe(3)
    expect(call('setTouchingDatesOnInverted').sqlstate).toBe('23514')
  })

  it('ningún rechazo escribió nada', () => {
    expect(facts['afterRejections']).toBe(true)
  })
})

describe('set_china_container_transport: PT409 y la clave de la edición', () => {
  it('una clave vieja da PT409 (nunca 40001, que PostgREST reintentaría 60 s), con un mensaje que manda a recargar', () => {
    expect(call('setStaleToken')).toEqual({ sqlstate: 'PT409', message: STALE })
    const { src } = sqlFunction('set_china_container_transport')
    expect(src).toContain("errcode = 'PT409'")
    expect(src).not.toMatch(/errcode\s*=\s*'40001'/)
  })

  it('si UNA unidad cambió mientras tanto, PT409 y no se escribe NINGUNA (ni una auditoría)', () => {
    expect(call('setAfterConcurrentChange')).toEqual({
      sqlstate: 'PT409',
      message: STALE,
    })
    expect(facts['concurrent']).toEqual({
      // La clave que lee ahora la pantalla es otra: la de la unidad que cambió.
      tokenMoved: true,
      // u1 y u2 conservan lo suyo; u3 tiene lo de la otra persona; la entregada, lo viejo.
      bookingsAfterFailure: ['BK-1', 'BK-1', 'BK-OTRA-PERSONA', 'BK-OLD'],
      audit: 0,
    })
  })

  it('la comparación es DESPUÉS de tomar los candados de fila, en orden de unidad', () => {
    const { src } = sqlFunction('set_china_container_transport')
    const lock = src.indexOf('for update of tr')
    const compare = src.indexOf('v_max is distinct from p_expected_updated_at')
    const write = src.indexOf('update public.china_unit_transport')
    expect(lock).toBeGreaterThanOrEqual(0)
    expect(src.slice(lock - 120, lock)).toMatch(/order by tr\.unit_id/)
    expect(compare).toBeGreaterThan(lock)
    expect(write).toBeGreaterThan(compare)
  })

  it('un contenedor que no existe, o que sólo tiene unidades entregadas, da PT409: no hay nada en curso que editar', () => {
    expect(call('setNoSuchContainer')).toEqual({
      sqlstate: 'PT409',
      message:
        'El contenedor "NO-EXISTE" ya no tiene unidades en curso: cambió mientras lo editabas. Recargá la hoja.',
    })
    expect(call('setOnlyFinalContainer').sqlstate).toBe('PT409')
  })
})

describe('set_china_container_transport: la edición', () => {
  const edit = facts['edit']

  it('cambia el transporte de TODAS las unidades en curso del contenedor —aunque el número esté escrito de otra forma— y devuelve cuántas', () => {
    expect(edit.written).toBe(3)
    for (const unit of ['Sonda C4 U1', 'Sonda C4 U2', 'Sonda C4 U3']) {
      const [carrier, , , booking, , eta] = edit.after[unit]
      expect(carrier, unit).toBe('Sonda C4 Naviera B')
      // El booking se guarda sin los espacios de los costados.
      expect(booking, unit).toBe('BK-NUEVO')
      expect(eta, unit).toBe('2026-11-20')
    }
  })

  it('cada unidad conserva lo que el cambio no menciona: puertos y salida', () => {
    expect(edit.after['Sonda C4 U1']).toEqual([
      'Sonda C4 Naviera B',
      'Sonda C4 Puerto A',
      'Sonda C4 Puerto B',
      'BK-NUEVO',
      '2026-10-01',
      '2026-11-20',
      'SONDAC4-100',
    ])
    expect(edit.after['Sonda C4 U2'][4]).toBe('2026-10-02')
    expect(edit.after['Sonda C4 U3'].slice(1, 3)).toEqual([null, null])
  })

  it('no toca el número de contenedor de ninguna (cada una conserva su escritura) ni las unidades de otros contenedores', () => {
    expect(edit.after['Sonda C4 U2'][6]).toBe(' sondac4-100 ')
    expect(edit.after['Sonda C4 U3'][6]).toBe('SondaC4-100')
    expect(edit.after['Sonda C4 U5']).toEqual(facts['before']['Sonda C4 U5'])
    expect(edit.after['Sonda C4 U8']).toEqual(facts['before']['Sonda C4 U8'])
  })

  it('una unidad ENTREGADA con el mismo número (un contenedor reusado) no se toca: ni sus datos ni su updated_at', () => {
    expect(edit.after['Sonda C4 U4']).toEqual(facts['before']['Sonda C4 U4'])
    // [naviera, booking, llegada, updated_at sin cambiar]
    expect(facts['finalUntouched']).toEqual([
      'Sonda C4 Naviera B',
      'BK-OLD',
      '2026-02-01',
      true,
    ])
  })

  it('deja UNA fila de auditoría por unidad, de quien editó, y sólo con lo que cambió, con nombres', () => {
    expect(edit.auditRows).toBe(3)
    expect(edit.auditActor).toBe(3)
    expect(edit.updatedBy).toBe(3)
    expect(edit.auditTargets).toEqual([
      'Sonda C4 U1',
      'Sonda C4 U2',
      'Sonda C4 U3',
    ])
    // [target_table, old_data, new_data]: el contenedor va en las dos (identifica; no «cambió»).
    expect(edit.auditSample).toEqual([
      [
        'china_unit_transport',
        {
          eta: '2026-11-10',
          carrier: 'Sonda C4 Naviera A',
          container_number: 'SONDAC4-100',
          booking_reference: 'BK-1',
        },
        {
          eta: '2026-11-20',
          carrier: 'Sonda C4 Naviera B',
          container_number: 'SONDAC4-100',
          booking_reference: 'BK-NUEVO',
        },
      ],
      [
        'china_unit_transport',
        {
          eta: '2026-11-12',
          carrier: 'Sonda C4 Naviera A',
          container_number: ' sondac4-100 ',
          booking_reference: 'BK-1',
        },
        {
          eta: '2026-11-20',
          carrier: 'Sonda C4 Naviera B',
          container_number: ' sondac4-100 ',
          booking_reference: 'BK-NUEVO',
        },
      ],
      [
        'china_unit_transport',
        {
          eta: null,
          carrier: null,
          container_number: 'SondaC4-100',
          booking_reference: null,
        },
        {
          eta: '2026-11-20',
          carrier: 'Sonda C4 Naviera B',
          container_number: 'SondaC4-100',
          booking_reference: 'BK-NUEVO',
        },
      ],
    ])
  })

  it('la edición sube la clave: la que se leyó antes ya no sirve (la reutilizada da PT409)', () => {
    expect(edit.tokenMoved).toBe(true)
    expect(call('setReplayOldToken')).toEqual({
      sqlstate: 'PT409',
      message: STALE,
    })
  })

  it('repetir el mismo cambio con la clave nueva no escribe, no audita y no mueve la clave', () => {
    expect(facts['repeat']).toEqual({ written: 0, audit: 0, tokenSame: true })
  })

  it('una clave con null LIMPIA el campo en todas las unidades; las ausentes no se tocan; sólo se audita lo que cambió', () => {
    const clear = facts['clear']
    expect(clear.written).toBe(3)
    for (const unit of ['Sonda C4 U1', 'Sonda C4 U2', 'Sonda C4 U3']) {
      const [, origin, , booking] = clear.after[unit]
      expect(origin, unit).toBeNull()
      expect(booking, unit).toBeNull()
    }
    // El destino de u1 y u2 (no mencionado) sigue; la naviera también.
    expect(clear.after['Sonda C4 U1'][2]).toBe('Sonda C4 Puerto B')
    expect(clear.after['Sonda C4 U1'][0]).toBe('Sonda C4 Naviera B')
    // u3 no tenía puerto de origen: su fila sólo lleva el booking.
    expect(clear.auditSample[2]).toEqual([
      {
        container_number: 'SondaC4-100',
        booking_reference: 'BK-NUEVO',
      },
      { container_number: 'SondaC4-100', booking_reference: null },
    ])
  })

  it('una cadena vacía también limpia (naviera en blanco = sin especificar)', () => {
    const blank = facts['blankClears']
    expect(blank.written).toBe(3)
    expect(blank.after['Sonda C4 U1'][0]).toBeNull()
    expect(blank.after['Sonda C4 U1'][5]).toBeNull()
  })

  it('escribir las dos fechas de una vez se valida con el resultado, no contra lo viejo', () => {
    const both = facts['bothDates']
    expect(both.written).toBe(2)
    expect(both.after['Sonda C4 U5'].slice(4, 6)).toEqual([
      '2027-01-01',
      '2027-02-01',
    ])
    expect(both.after['Sonda C4 U6'].slice(4, 6)).toEqual([
      '2027-01-01',
      '2027-02-01',
    ])
  })
})

// ── «Marcar llegó»: change_china_units_state sobre las unidades de un contenedor ──

describe('«Marcar llegó» (mover por lote las unidades de un contenedor)', () => {
  it('mueve las que puede y dice por qué no las otras, con el motivo de la base y el SQLSTATE de cada una', () => {
    // [unidad, ok, SQLSTATE, motivo]
    expect(facts['arrival'].rows).toEqual([
      [
        'Sonda C4 U1',
        false,
        'P0001',
        'Faltan datos obligatorios para "Sonda C4 en tránsito": VIN',
      ],
      [
        'Sonda C4 U2',
        false,
        'P0001',
        'Transición no permitida entre esos estados',
      ],
      ['Sonda C4 U3', true, null, null],
    ])
  })

  it('las que no se movieron quedan donde estaban; la que se movió lleva la nota en su historial y una auditoría', () => {
    expect(facts['arrival'].states).toEqual({
      'Sonda C4 U1': 'Sonda C4 inicial',
      'Sonda C4 U2': 'Sonda C4 en tránsito',
      'Sonda C4 U3': 'Sonda C4 en tránsito',
    })
    expect(facts['arrival'].historyNotes).toEqual([
      'Llegó en contenedor SONDAC4-100',
    ])
    expect(facts['arrival'].audit).toBe(1)
  })

  it('una unidad que otra persona ya movió da PT409 sólo ella; las demás se mueven', () => {
    expect(facts['arrivalStale']).toEqual([
      ['Sonda C4 U5', false, 'PT409'],
      ['Sonda C4 U8', true, null],
    ])
  })

  it('sin china.unit.advance la llamada entera falla (42501), aun con china.unit.read', () => {
    expect(call('arrivalNoAdvanceKey')).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para mover unidades China de fase.',
    })
  })

  it('quien sólo tiene china.unit.advance mueve (la RPC es DEFINER y no devuelve datos de la unidad)', () => {
    expect(facts['arrivalAdvanceOnly']).toEqual([[true, null]])
  })
})

// ── Nada de lo que existe cambia ──────────────────────────────────────────────

describe('C4 es aditivo: no redefine nada que ya existía', () => {
  const FIRST_C4 = '20261004110000'
  const files = migrationFiles().filter((f) => f >= FIRST_C4)

  function code(file: string): string {
    return fs
      .readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
  }

  it('hay dos migraciones de C4 y el valor de log_action va SOLO en la suya (55P04)', () => {
    expect(files).toContain('20261004110000_china_container_log_action.sql')
    expect(files).toContain('20261004120000_china_containers.sql')
    const logAction = code('20261004110000_china_container_log_action.sql')
    expect(logAction).toMatch(
      /ADD VALUE IF NOT EXISTS 'china_container_transport_updated'/,
    )
    expect(logAction).not.toMatch(/CREATE\s/i)
    expect(code('20261004120000_china_containers.sql')).not.toMatch(
      /ALTER TYPE/i,
    )
  })

  it('la migración de las funciones sólo crea las dos de C4: ninguna tabla, política ni trigger, y ningún OR REPLACE sobre una función vieja', () => {
    const sql = code('20261004120000_china_containers.sql')
    expect(sql).not.toMatch(
      /CREATE\s+(OR\s+REPLACE\s+)?(TABLE|TRIGGER|POLICY|VIEW)/i,
    )
    expect(sql).not.toMatch(/\b(ALTER|DROP)\s+(TABLE|POLICY|TRIGGER)/i)
    const created = [
      ...sql.matchAll(/CREATE OR REPLACE FUNCTION "public"\."(\w+)"/g),
    ].map((m) => m[1])
    expect(created).toEqual([
      'china_container_groups',
      'set_china_container_transport',
    ])
  })

  it('las dos nacen sin EXECUTE para anon, con la firma completa, y con EXECUTE para authenticated', () => {
    const sql = code('20261004120000_china_containers.sql')
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) FROM "anon";',
    )
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) FROM "anon";',
    )
    expect(sql).toContain(
      'GRANT ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) TO "authenticated";',
    )
    expect(sql).toContain(
      'GRANT ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) TO "authenticated";',
    )
  })
})
