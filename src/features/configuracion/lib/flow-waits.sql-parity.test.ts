import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  flowWaitsProbe,
  sqlCheckConstraint,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * E1 de `docs/flujos-por-origen.md` (§3.2, §9, §12): las esperas existen y los
 * lectores las toleran. Una espera es una fila más de la tabla de requisitos
 * (`kind = 'wait'`) que nombra una fase del OTRO flujo; hasta E2 nadie la evalúa (E2 la evalúa: logistica/lib/flow-waits-evaluation.sql-parity.test.ts).
 *
 * Lo que este archivo fija, contra el catálogo congelado (no necesita la base):
 *
 *  1. LA FORMA — el CHECK de `kind` admite `wait` y el que ata `wait` a su columna;
 *     las dos RPC de alta tienen la MISMA firma (para que `FlujosScreen` las reciba
 *     por props y el trío de C1 no tenga que adaptar nada).
 *  2. «NINGÚN NÚMERO CAMBIA» — cada lector SQL de requisitos, corrido como dueño
 *     antes y después de insertar a mano una espera bloqueante, da exactamente lo
 *     mismo; con un control positivo que prueba que la comparación SÍ vería una
 *     diferencia.
 *  3. QUE NO FRENA — un vehículo y un repuesto entran a una fase que lleva una
 *     espera bloqueante (la evalúa E2), y un documento bloqueante sigue frenando
 *     con su mensaje de siempre.
 *  4. LO QUE SE RECHAZA, lo que audita, y borrar una fase que otro flujo espera.
 *
 * Los cuerpos de las ocho funciones que E1 redefine (sólo inserciones) los fija
 * `flow-waits-bodies.test.ts`.
 */

const probe = flowWaitsProbe()
const OK = { sqlstate: null, message: null }

describe('E1 — la forma', () => {
  it('`kind` admite `wait` en las dos tablas, y no admite nada más', () => {
    for (const name of [
      'vehicle_state_requirements_kind_check',
      'part_state_requirements_kind_check',
    ]) {
      const def = sqlCheckConstraint(name).definition
      expect(def, name).toContain("'document'::text")
      expect(def, name).toContain("'field'::text")
      expect(def, name).toContain("'wait'::text")
      expect(def.match(/'[a-z]+'::text/g), name).toHaveLength(3)
    }
  })

  it('`wait` ⇔ la columna wait_* no es nula: una en USA, y desde C6 EXACTAMENTE UNA de las dos (USA o China) en Repuestos', () => {
    expect(
      sqlCheckConstraint('vehicle_state_requirements_wait_check').definition,
    ).toBe("CHECK ((kind = 'wait'::text) = (wait_part_state_id IS NOT NULL))")
    // E1 dejó una sola columna (wait_vehicle_state_id) y anunció que con C6 el CHECK pasa a
    // «exactamente una» (§3.2): una espera a una fase de China tiene wait_china_state_id y no
    // la otra. Mismo nombre: un rechazo sigue diciendo «part_state_requirements_wait_check».
    expect(
      sqlCheckConstraint('part_state_requirements_wait_check').definition,
    ).toBe(
      "CHECK ((kind = 'wait'::text) = (num_nonnulls(wait_vehicle_state_id, wait_china_state_id) = 1) AND num_nonnulls(wait_vehicle_state_id, wait_china_state_id) <= 1)",
    )
  })

  it('las FK de la fase esperada son RESTRICT (no cascadean: la espera es configuración del otro flujo)', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261003190000_flow_waits.sql'),
      'utf8',
    )
    expect(sql).toMatch(
      /"vehicle_state_requirements_wait_part_state_id_fkey"\s+FOREIGN KEY \("wait_part_state_id"\) REFERENCES "public"\."part_states"\("id"\) ON DELETE RESTRICT/,
    )
    expect(sql).toMatch(
      /"part_state_requirements_wait_vehicle_state_id_fkey"\s+FOREIGN KEY \("wait_vehicle_state_id"\) REFERENCES "public"\."vehicle_states"\("id"\) ON DELETE RESTRICT/,
    )
    // Y las dos columnas nacen NULL, sin DEFAULT: no reescriben la tabla ni piden UPDATE.
    expect(sql).toMatch(/ADD COLUMN "wait_part_state_id" "uuid";/)
    expect(sql).toMatch(/ADD COLUMN "wait_vehicle_state_id" "uuid";/)
  })

  it('las dos RPC de alta tienen exactamente la misma firma, con `is_blocking` en false por defecto', () => {
    expect(sqlFunction('add_part_state_wait').args).toBe(
      sqlFunction('add_vehicle_state_wait').args,
    )
    expect(sqlFunction('add_vehicle_state_wait').args).toBe(
      'p_state_id uuid, p_wait_state_id uuid, p_is_blocking boolean, p_notes text',
    )
    // `pg_get_function_identity_arguments` no trae los DEFAULT: se leen del archivo.
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261003190000_flow_waits.sql'),
      'utf8',
    )
    expect(
      sql.match(
        /"p_is_blocking" boolean DEFAULT false,\n  "p_notes" "text" DEFAULT NULL::"text"/g,
      ),
    ).toHaveLength(2)
  })

  it('las dos son SECURITY DEFINER con search_path fijo, y repiten el REVOKE estático a anon con firma completa', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261003190000_flow_waits.sql'),
      'utf8',
    )
    for (const name of ['add_vehicle_state_wait', 'add_part_state_wait']) {
      const fn = sqlFunction(name)
      expect(fn.securityDefiner, name).toBe(true)
      expect(fn.config, name).toEqual(['search_path=public'])
      const sig = `"public"."${name}"("uuid", "uuid", boolean, "text")`
      expect(sql, name).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
      expect(sql, name).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
      expect(sql, name).toContain(
        `GRANT ALL ON FUNCTION ${sig} TO "authenticated";`,
      )
    }
  })

  it('no hay `log_action` nuevo: la espera audita con los verbos de siempre', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261003190000_flow_waits.sql'),
      'utf8',
    )
    expect(sql).not.toMatch(/ALTER TYPE .*log_action/i)
    expect(sql).not.toMatch(/ADD VALUE/i)
  })
})

describe('E1 — una espera insertada a mano no cambia ningún número', () => {
  it('la comparación tiene qué comparar (ningún lector estaba vacío)', () => {
    expect(probe.readers.nonEmpty).toEqual({
      chainSummary: true,
      inboxFacts: true,
      documentCoverage: true,
    })
  })

  it('la cadena, la cobertura documental, la bandeja y las tareas de documento dan EXACTAMENTE lo mismo', () => {
    expect(probe.readers.chainSummary.same).toBe(true)
    expect(probe.readers.documentCoverage.same).toBe(true)
    expect(probe.readers.inboxFacts.same).toBe(true)
    expect(probe.readers.documentTaskFacts.same).toBe(true)
  })

  it('la cadena no cuenta ningún vehículo «trabado» por la espera (cero antes y después)…', () => {
    expect(probe.readers.chainSummary.blockedBefore).toBe(0)
    expect(probe.readers.chainSummary.blockedAfter).toBe(0)
  })

  it('…pero SÍ cuenta uno por un documento bloqueante (control positivo: si no, «idéntico» no probaría nada)', () => {
    expect(probe.readers.chainSummary.blockedWithDocument).toBe(1)
  })
})

describe('E1 — una espera bloqueante no frena a nadie (la evalúa E2)', () => {
  it('un vehículo entra a una fase que lleva una espera bloqueante', () => {
    expect(probe.moves.vehicleIntoBlockingWait).toEqual(OK)
    expect(probe.moves.vehicleStateAfter).toBe('Sonda E1 destino')
  })

  it('un repuesto entra a una fase que lleva una espera bloqueante', () => {
    expect(probe.moves.partIntoBlockingWait).toEqual(OK)
    expect(probe.moves.partStateAfter).toBe('Sonda E1 P destino')
  })

  it('con una espera y un documento bloqueante en la misma fase, frena el documento con su mensaje de siempre', () => {
    expect(probe.moves.vehicleWaitAndDocument).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda E1 destino con documento": Sonda E1 documento',
    })
    expect(probe.moves.partWaitAndDocument).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda E1 P destino con documento": Sonda E1 documento de repuesto',
    })
  })
})

describe('E1 — lo que se rechaza al insertar directo', () => {
  it('una espera nace con `kind = wait`, un archivo mínimo y sin bloquear', () => {
    expect(probe.shape.vehicleWaitBorn).toEqual({
      kind: 'wait',
      minFiles: 1,
      isBlocking: false,
    })
    expect(probe.shape.partWaitBorn).toEqual(probe.shape.vehicleWaitBorn)
  })

  it.each(['MinFiles', 'MaxFiles', 'MimeTypes'] as const)(
    'una espera no trae cantidad ni formato (%s) → 23514 con su mensaje, en los dos flujos',
    (what) => {
      const expected = {
        sqlstate: '23514',
        message:
          'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.',
      }
      expect(probe.shape[`vehicle${what}`]).toEqual(expected)
      expect(probe.shape[`part${what}`]).toEqual(expected)
    },
  )

  it('`wait` sin fase, y `document` con fase, los rechaza el CHECK que las ata (23514)', () => {
    expect(probe.shape.vehicleWaitWithoutPhase).toEqual({
      sqlstate: '23514',
      message:
        'new row for relation "vehicle_state_requirements" violates check constraint "vehicle_state_requirements_wait_check"',
    })
    expect(probe.shape.partWaitWithoutPhase).toEqual({
      sqlstate: '23514',
      message:
        'new row for relation "part_state_requirements" violates check constraint "part_state_requirements_wait_check"',
    })
    expect(probe.shape.vehicleDocumentWithPhase.sqlstate).toBe('23514')
    expect(probe.shape.partDocumentWithPhase.sqlstate).toBe('23514')
  })

  it('la misma espera dos veces en la misma fase → 23505 (índice único parcial)', () => {
    expect(probe.shape.vehicleDuplicate).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "vehicle_state_requirements_state_wait_key"',
    })
    expect(probe.shape.partDuplicate).toEqual({
      sqlstate: '23505',
      message:
        'duplicate key value violates unique constraint "part_state_requirements_state_wait_key"',
    })
  })

  it('una espera y un requisito de dato conviven en la misma fase (el índice parcial no toca a los demás)', () => {
    expect(probe.shape.vehicleCoexists).toEqual(OK)
  })
})

describe('E1 — add_vehicle_state_wait y add_part_state_wait', () => {
  it('crean la espera (sin bloquear por defecto, con la nota recortada) y auditan con nombre legible', () => {
    expect(probe.add.vehicleOk.outcome).toEqual(OK)
    expect(probe.add.vehicleOk.row).toEqual({
      kind: 'wait',
      isBlocking: false,
      notes: 'una nota',
    })
    expect(probe.add.vehicleOk.audit).toEqual({
      action: 'state_requirement_created',
      targetTable: 'vehicle_state_requirements',
      newData: {
        kind: 'wait',
        name: 'Espera a «Sonda E1 P esperada» de Repuestos → Sonda E1 destino',
        notes: 'una nota',
        wait_flow: 'Repuestos',
        state_name: 'Sonda E1 destino',
        is_blocking: false,
        wait_state_name: 'Sonda E1 P esperada',
      },
    })
    expect(probe.add.partOk.outcome).toEqual(OK)
    expect(probe.add.partOk.row).toEqual(probe.add.vehicleOk.row)
    expect(probe.add.partOk.audit).toEqual({
      action: 'state_requirement_created',
      targetTable: 'part_state_requirements',
      newData: {
        kind: 'wait',
        name: 'Espera a «Sonda E1 V esperada» de USA → Sonda E1 P destino',
        notes: 'una nota',
        wait_flow: 'USA',
        state_name: 'Sonda E1 P destino',
        is_blocking: false,
        wait_state_name: 'Sonda E1 V esperada',
      },
    })
  })

  it('bloqueante cuando se pide', () => {
    expect(probe.add.vehicleBlocking).toEqual({ outcome: OK, isBlocking: true })
    expect(probe.add.partBlocking).toEqual({ outcome: OK, isBlocking: true })
  })

  it('la misma espera dos veces → 23505 con el nombre de las dos fases', () => {
    expect(probe.add.vehicleDuplicate).toEqual({
      sqlstate: '23505',
      message:
        '«Sonda E1 P esperada» de Repuestos ya es una espera de «Sonda E1 destino».',
    })
    expect(probe.add.partDuplicate).toEqual({
      sqlstate: '23505',
      message:
        '«Sonda E1 V esperada» de USA ya es una espera de «Sonda E1 P destino».',
    })
  })

  it('sin la clave de configurar el flujo → 42501 (un asesor), con el texto de cada flujo', () => {
    expect(probe.add.vehicleNoPermission).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar los requisitos de una fase.',
    })
    expect(probe.add.partNoPermission).toEqual({
      sqlstate: '42501',
      message:
        'No tenés permiso para configurar los requisitos de una fase de repuestos.',
    })
  })

  it('un usuario bloqueado → 42501, como en toda RPC de configuración', () => {
    expect(probe.add.vehicleBlockedUser.sqlstate).toBe('42501')
  })

  it('una fase propia o esperada que no existe → 23503, nombrando el flujo', () => {
    const ghost = '00000000-0000-0000-0000-00000000e101'
    expect(probe.add.vehicleMissingOwnState).toEqual({
      sqlstate: '23503',
      message: `La fase ${ghost} no existe.`,
    })
    expect(probe.add.partMissingOwnState).toEqual(
      probe.add.vehicleMissingOwnState,
    )
    expect(probe.add.vehicleMissingWaitState).toEqual({
      sqlstate: '23503',
      message: `La fase ${ghost} del flujo Repuestos no existe.`,
    })
    expect(probe.add.partMissingWaitState).toEqual({
      sqlstate: '23503',
      message: `La fase ${ghost} del flujo USA no existe.`,
    })
  })
})

describe('E1 — la auditoría nombra una espera', () => {
  it('al cambiar su bloqueo, el nombre es el de la espera y nunca «?»', () => {
    expect(probe.audit.vehicleSetBlocking).toEqual({
      old: {
        name: 'Espera a «Sonda E1 P esperada» de Repuestos → Sonda E1 destino',
        is_blocking: false,
      },
      new: {
        name: 'Espera a «Sonda E1 P esperada» de Repuestos → Sonda E1 destino',
        is_blocking: true,
      },
    })
    expect(probe.audit.partSetBlocking).toEqual({
      old: {
        name: 'Espera a «Sonda E1 V esperada» de USA → Sonda E1 P destino',
        is_blocking: false,
      },
      new: {
        name: 'Espera a «Sonda E1 V esperada» de USA → Sonda E1 P destino',
        is_blocking: true,
      },
    })
  })

  it('sin cambio real de bloqueo no escribe ni audita (como siempre)', () => {
    expect(probe.audit.vehicleSetBlockingNoChange).toEqual({
      outcome: OK,
      auditRows: 0,
    })
  })

  it('al quitarla, la bitácora guarda su nombre, la fase que la tenía y su bloqueo', () => {
    expect(probe.audit.vehicleRemove).toEqual({
      name: 'Espera a «Sonda E1 P esperada» de Repuestos → Sonda E1 destino',
      notes: 'una nota',
      state_name: 'Sonda E1 destino',
      is_blocking: true,
      document_type_name: 'Espera a «Sonda E1 P esperada» de Repuestos',
    })
    expect(probe.audit.partRemove).toEqual({
      name: 'Espera a «Sonda E1 V esperada» de USA → Sonda E1 P destino',
      notes: 'una nota',
      state_name: 'Sonda E1 P destino',
      is_blocking: true,
      document_type_name: 'Espera a «Sonda E1 V esperada» de USA',
    })
  })

  it('la RPC que edita cantidad y formato rechaza una espera con 22023 (el texto dice «dato»: decidido en E1)', () => {
    for (const outcome of [probe.shapeRpc.vehicle, probe.shapeRpc.part]) {
      expect(outcome).toEqual({
        sqlstate: '22023',
        message:
          'Este requisito pide un dato, no un documento: no tiene cantidad ni formato para editar.',
      })
    }
  })
})

describe('E1 — borrar una fase que otro flujo espera', () => {
  it('una sola fase la espera → 23514 con su nombre y la salida (quitar la espera o jubilar)', () => {
    expect(probe.delete.vehicleOneWaiter).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 V esperada»: la fase «Sonda E1 P destino» del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.',
    })
    expect(probe.delete.partOneWaiter).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 P esperada»: la fase «Sonda E1 destino» del flujo USA espera a ésta. Quitá esa espera o jubilá esta fase.',
    })
  })

  it('varias fases la esperan → 23514 con la cuenta y sus nombres, en orden', () => {
    expect(probe.delete.vehicleSeveralWaiters).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 V esperada también»: 2 fases del flujo Repuestos esperan a ésta («Sonda E1 P destino», «Sonda E1 P destino con documento»). Quitá esas esperas o jubilá esta fase.',
    })
    expect(probe.delete.partSeveralWaiters).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 P esperada también»: 2 fases del flujo USA esperan a ésta («Sonda E1 destino», «Sonda E1 destino con documento»). Quitá esas esperas o jubilá esta fase.',
    })
  })

  it('los chequeos de siempre van primero: con un vehículo (o un repuesto) en la fase, el mensaje es el de hoy', () => {
    expect(probe.delete.vehicleWithVehicleAndWaiter).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 V con vehículo»: 1 vehículo(s) están en esta fase ahora mismo.',
    })
    expect(probe.delete.partWithItemAndWaiter).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 P con repuesto»: 1 repuesto(s) están en esta fase ahora mismo.',
    })
  })

  it('sin ninguna espera que la nombre, borrar da lo de siempre (el mensaje de hoy, o se borra)', () => {
    expect(probe.delete.vehicleWithVehicleOnly).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 origen»: 1 vehículo(s) están en esta fase ahora mismo.',
    })
    expect(probe.delete.partWithItemOnly).toEqual({
      sqlstate: '23514',
      message:
        'No se puede borrar «Sonda E1 P inicial»: 1 repuesto(s) están en esta fase ahora mismo.',
    })
    expect(probe.delete.vehiclePlain).toEqual(OK)
    expect(probe.delete.partPlain).toEqual(OK)
  })

  it('un DELETE directo por la API lo frena la FK RESTRICT (23503): es la red de abajo del mensaje legible', () => {
    expect(probe.delete.rawVehicleDelete).toEqual({
      sqlstate: '23503',
      message:
        'update or delete on table "vehicle_states" violates foreign key constraint "part_state_requirements_wait_vehicle_state_id_fkey" on table "part_state_requirements"',
    })
    expect(probe.delete.rawPartDelete).toEqual({
      sqlstate: '23503',
      message:
        'update or delete on table "part_states" violates foreign key constraint "vehicle_state_requirements_wait_part_state_id_fkey" on table "vehicle_state_requirements"',
    })
  })

  it('quitadas las esperas que la nombran, la fase se borra', () => {
    expect(probe.delete.vehicleAfterRemoval).toEqual(OK)
    expect(probe.delete.partAfterRemoval).toEqual(OK)
  })

  it('una fase que ESPERA (no la esperada) se borra y su espera se va con ella, en cascada', () => {
    expect(probe.delete.waitingPhaseCascades).toEqual({
      outcome: OK,
      remainingWaits: 0,
    })
  })
})
