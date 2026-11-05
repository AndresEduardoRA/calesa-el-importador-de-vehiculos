import { describe, expect, it } from 'vitest'

import {
  columnInsertGrants,
  columnUpdateGrants,
  historyFiles,
  policyText,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePoliciesWithoutLock,
  vehicleNotesProbe,
} from '../../../../test/sql-parity/catalog'

/**
 * S1 (docs/DECISIONES.md, 2026-10-08): el bloc de notas de un vehículo USA.
 *
 * Tres redes en una:
 *
 *  1. LA CONDUCTA (`test/sql-parity/vehicle-notes-probe.ts`): cada caso llama como
 *     el actor que corresponde (`set local role authenticated`, lo que hace
 *     PostgREST), dentro de un `BEGIN … ROLLBACK`. «Sólo su autor las edita o las
 *     borra, aunque se llame a la API directo» se prueba ahí, no se lee de una
 *     política.
 *  2. LA FORMA contra el catálogo: políticas, grants por columna, triggers, el
 *     CHECK. Lo que se fija a propósito es lo que NO está: ni DELETE, ni GRANT de
 *     las columnas que sellan la base, ni UPDATE en el vínculo.
 *  3. EL TEXTO de `change_vehicle_state`: es la función que mueve TODOS los
 *     vehículos y ya corre en producción. S1 la redefine desde su cuerpo vigente
 *     (E2) y este test fija exactamente qué cambia: nada se quita salvo una línea
 *     (la del insert en el historial, que gana `returning`), y lo agregado es la
 *     lista literal de abajo.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = vehicleNotesProbe()

const OK = { sqlstate: null, message: null }
const only = (o: { sqlstate: string | null; message: string | null }) => ({
  sqlstate: o.sqlstate,
  message: o.message,
})

const AUTHOR_MSG = 'Una nota sólo la modifica o la borra quien la escribió.'
const DELETED_MSG = 'La nota ya está borrada y no se modifica.'
const SAME_VEHICLE_MSG =
  'El documento tiene que ser del mismo vehículo que la nota, y ninguno de los dos puede estar borrado.'

describe('vehicle_notes: el alta', () => {
  it('quien ve la logística del vehículo escribe, y el autor sale de la sesión', () => {
    expect(only(probe.ownerInsert)).toEqual(OK)
    expect(probe.ownerNoteAuthor).toEqual({
      createdBy: true,
      updatedBy: true,
      notDeleted: true,
    })
    // Un asesor que no es owner ni admin, pero registró el vehículo.
    expect(only(probe.advisorInsert)).toEqual(OK)
    expect(probe.advisorNoteAuthor).toBe(true)
  })

  it('el cliente no escribe el autor ni el vínculo con el historial (sin GRANT de columna, 42501)', () => {
    for (const forged of [probe.forgedAuthor, probe.forgedHistory]) {
      expect(only(forged)).toEqual({
        sqlstate: '42501',
        message: 'permission denied for table vehicle_notes',
      })
    }
  })

  it('una nota vacía, en blanco (también de saltos de línea) o de más de 2000 caracteres se rechaza (23514)', () => {
    for (const bad of [probe.emptyBody, probe.blankBody, probe.tooLong]) {
      expect(bad.sqlstate).toBe('23514')
      expect(bad.message).toContain('vehicle_notes_body_chk')
    }
    // Y 2000 justos pasan.
    expect(only(probe.exactly2000)).toEqual(OK)
  })

  it('sin acceso al vehículo no se escribe (RLS)', () => {
    expect(only(probe.noAccessInsert)).toEqual({
      sqlstate: '42501',
      message:
        'new row violates row-level security policy for table "vehicle_notes"',
    })
  })

  it('un vehículo en la papelera no recibe notas, ni siquiera del owner', () => {
    expect(only(probe.trashedVehicleInsert)).toEqual({
      sqlstate: '42501',
      message:
        'new row violates row-level security policy for table "vehicle_notes"',
    })
  })
})

describe('vehicle_notes: la lectura', () => {
  it('se lee como vehicle_documents: quien ve la logística del vehículo, y nadie más', () => {
    expect(probe.read.owner).toBe(2)
    expect(probe.read.advisorA).toBe(2)
    expect(probe.read.advisorB).toBe(0)
  })

  it('la política de lectura es la de vehicle_documents sin el filtro de borradas', () => {
    const notes = policyText('vehicle_notes: leer')
    const documents = policyText('vehicle_documents: leer')
    expect(notes).toContain("has_permission('logistics.read.all'::text)")
    expect(notes).toContain('can_access_vehicle_logistics(vehicle_id)')
    // Misma regla de acceso: la de documentos es ésta MÁS «deleted_at IS NULL».
    expect(documents).toContain("has_permission('logistics.read.all'::text)")
    expect(documents).toContain('can_access_vehicle_logistics(vehicle_id)')
    expect(notes).not.toContain('deleted_at')
  })

  it('las notas de un vehículo en la papelera se esconden con su padre (RESTRICTIVE de papelera)', () => {
    expect(probe.read.ownerTrashedVehicle).toBe(0)
    expect(sqlPolicy('vehicle_notes: vehículo fuera de la papelera')).toEqual({
      table: 'vehicle_notes',
      command: 'SELECT',
      roles: ['public'],
      permissive: 'RESTRICTIVE',
      using:
        '(EXISTS ( SELECT 1\n   FROM vehicles v\n  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))',
      withCheck: null,
    })
  })
})

describe('vehicle_notes: sólo su autor las edita o las borra (aunque se llame a la API directo)', () => {
  it('la nota de otro no se edita ni se borra: 42501 con el mensaje de la base', () => {
    expect(only(probe.editByOther)).toEqual({
      sqlstate: '42501',
      message: AUTHOR_MSG,
    })
    expect(only(probe.deleteByOther)).toEqual({
      sqlstate: '42501',
      message: AUTHOR_MSG,
    })
  })

  it('el autor edita su nota y la base sella quién', () => {
    expect(only(probe.editByAuthor)).toEqual(OK)
    expect(probe.editStamp).toEqual({
      bodyChanged: true,
      updatedByAuthor: true,
    })
  })

  it('el autor la borra SUAVE: la fila queda, con quién y cuándo', () => {
    expect(only(probe.deleteByAuthor)).toEqual(OK)
    expect(probe.deleteStamp).toEqual({
      deleted: true,
      deletedByAuthor: true,
      rowStillThere: true,
    })
  })

  it('una nota borrada no se edita ni se resucita (23514)', () => {
    expect(only(probe.editAfterDelete)).toEqual({
      sqlstate: '23514',
      message: DELETED_MSG,
    })
    expect(only(probe.undelete)).toEqual({
      sqlstate: '23514',
      message: DELETED_MSG,
    })
  })

  it('no hay DELETE, ni reasignar vehículo ni reescribir el autor (sin GRANT, 42501)', () => {
    for (const denied of [
      probe.directDelete,
      probe.reassignVehicle,
      probe.rewriteAuthor,
    ]) {
      expect(only(denied)).toEqual({
        sqlstate: '42501',
        message: 'permission denied for table vehicle_notes',
      })
    }
  })

  it('sin acceso al vehículo el UPDATE ni encuentra la fila (0 filas, sin error)', () => {
    expect(probe.noAccessEdit).toEqual({
      sqlstate: null,
      message: null,
      rows: 0,
    })
  })

  it('el ON DELETE SET NULL de un perfil (sólo cambia created_by) no se frena, y sin sesión la guarda no se aplica', () => {
    expect(probe.setNullPasses).toBe(true)
    expect(probe.noSession).toEqual({ sqlstate: null, message: null, rows: 1 })
  })

  it('la guarda y el sello son triggers de la tabla, y el índice del historial es único y parcial', () => {
    expect(probe.structure.notesTriggers).toEqual([
      'trg_vehicle_notes_author',
      'trg_vehicle_notes_stamp',
      'trg_vehicle_notes_upd',
    ])
    expect(probe.structure.historyIdUniqueIndex).toBe(true)
    expect(sqlTrigger('trg_vehicle_notes_author')).toMatchObject({
      table: 'vehicle_notes',
    })
    expect(sqlTrigger('trg_vehicle_notes_stamp')).toMatchObject({
      table: 'vehicle_notes',
    })
    // SECURITY INVOKER: usan la identidad de quien llama (auth.uid()).
    for (const fn of ['enforce_vehicle_note_author', 'stamp_vehicle_note']) {
      expect(sqlFunction(fn).securityDefiner).toBe(false)
    }
  })
})

describe('vehicle_notes: la forma en el catálogo', () => {
  it('el CHECK pide algo que no sea espacio en blanco (btrim solo dejaría pasar saltos de línea) y 2000 como tope', () => {
    const check = sqlCheckConstraint('vehicle_notes_body_chk')
    expect(check.table).toBe('vehicle_notes')
    expect(check.definition).toContain("body ~ '\\S'")
    expect(check.definition).toContain('char_length(body) <= 2000')
  })

  it('las políticas son exactamente las cuatro previstas: sin DELETE', () => {
    expect(
      tablePoliciesWithoutLock('vehicle_notes')
        .map((p) => `${p.permissive} ${p.command} ${p.name}`)
        .sort(),
    ).toEqual([
      'PERMISSIVE INSERT vehicle_notes: insertar',
      'PERMISSIVE SELECT vehicle_notes: leer',
      'PERMISSIVE UPDATE vehicle_notes: editar',
      'RESTRICTIVE SELECT vehicle_notes: vehículo fuera de la papelera',
    ])
  })

  it('escribir exige ver la logística del vehículo Y que el vehículo esté vivo', () => {
    for (const name of ['vehicle_notes: insertar', 'vehicle_notes: editar']) {
      const text = policyText(name)
      expect(text).toContain('can_access_vehicle_logistics(vehicle_id)')
      expect(text).toContain('v.deleted_at IS NULL')
      // No hay clave nueva: lo único que se pregunta es el acceso al vehículo.
      expect(text).not.toContain('has_permission')
    }
  })

  it('el cliente inserta (vehículo, cuerpo) y actualiza (cuerpo, borrado): nada más', () => {
    expect(columnInsertGrants('vehicle_notes')).toEqual(['body', 'vehicle_id'])
    expect(columnUpdateGrants('vehicle_notes')).toEqual(['body', 'deleted_at'])
  })
})

describe('change_vehicle_state deja la nota de la fase en vehicle_notes', () => {
  it('la nota queda vinculada a su fila del historial, recortada, con el autor de quien movió', () => {
    expect(only(probe.moveWithNote)).toEqual(OK)
    expect(probe.moveNote).toMatchObject({
      rows: 1,
      body: 'Llegó al puerto',
      linkedToHistory: true,
      authorIsMover: true,
    })
  })

  it('vehicle_state_history.note y el audit_logs NO se tocan: guardan lo que se escribió, con sus espacios', () => {
    expect(probe.moveNote.historyNote).toBe('  Llegó al puerto  ')
    expect(probe.moveNote.auditNote).toBe('  Llegó al puerto  ')
  })

  it('desde vehicle_notes se edita la nota y el historial sigue diciendo lo que se escribió', () => {
    expect(only(probe.editMoveNote)).toEqual(OK)
    expect(probe.editMoveNoteKeepsHistory).toBe(true)
  })

  it('sin nota, o con una en blanco, no hay fila (y el historial guarda lo de siempre)', () => {
    expect(only(probe.moveWithoutNote)).toEqual(OK)
    expect(probe.moveWithoutNoteRows).toBe(0)
    expect(only(probe.moveBlankNote)).toEqual(OK)
    expect(probe.moveBlankNoteRows).toBe(0)
    expect(probe.blankHistoryNote).toBe(' \t\n ')
  })

  it('más de 2000 caracteres se rechaza ANTES de escribir (23514, legible): el vehículo no se mueve; 2000 justos pasan', () => {
    expect(only(probe.moveTooLong)).toEqual({
      sqlstate: '23514',
      message: 'La nota admite hasta 2000 caracteres.',
    })
    expect(probe.moveTooLongWroteNothing).toBe(true)
    expect(only(probe.moveExactly2000)).toEqual(OK)
    expect(probe.moveExactly2000Length).toBe(2000)
  })

  it('una fila del historial tiene a lo sumo una nota (23505)', () => {
    expect(probe.secondNoteSameHistory.sqlstate).toBe('23505')
  })

  it('el preview (change_vehicle_state en sólo lectura) no escribe notas', () => {
    expect(probe.previewWritesNothing).toBe(true)
  })

  it('la nota automática de process_ended_auctions NO se vuelve editable: queda en el historial y sin fila en vehicle_notes', () => {
    expect(probe.auction).toEqual({ historyRows: 1, noteRows: 0 })
    const auctions = sqlFunction('process_ended_auctions').src
    expect(auctions).not.toContain('vehicle_notes')
  })
})

describe('vehicle_note_documents: los documentos de una nota', () => {
  it('adjuntar exige logistics.document.write además de ser el autor: sin la clave, 42501', () => {
    expect(probe.attachWithoutKey.sqlstate).toBe('42501')
    expect(only(probe.attach)).toEqual(OK)
  })

  it('sólo el autor de la nota adjunta (un owner con todas las claves no adjunta a la de otro)', () => {
    expect(probe.attachByNonAuthor.sqlstate).toBe('42501')
  })

  it('el documento es del mismo vehículo que la nota, y ninguno está borrado (23514)', () => {
    expect(only(probe.attachOtherVehicleDoc)).toEqual({
      sqlstate: '23514',
      message: SAME_VEHICLE_MSG,
    })
    expect(only(probe.attachToDeletedNote)).toEqual({
      sqlstate: '23514',
      message: SAME_VEHICLE_MSG,
    })
  })

  it('un documento está en a lo sumo una nota (23505)', () => {
    expect(probe.attachTwice.sqlstate).toBe('23505')
  })

  it('el vínculo no se reescribe ni se quita, y el autor lo pone la base', () => {
    for (const denied of [
      probe.attachForgedAuthor,
      probe.attachUpdate,
      probe.attachDelete,
    ]) {
      expect(only(denied)).toEqual({
        sqlstate: '42501',
        message: expect.stringContaining('permission denied for table'),
      })
    }
    expect(columnInsertGrants('vehicle_note_documents')).toEqual([
      'document_id',
      'note_id',
    ])
    expect(
      tablePoliciesWithoutLock('vehicle_note_documents')
        .map((p) => `${p.permissive} ${p.command} ${p.name}`)
        .sort(),
    ).toEqual([
      'PERMISSIVE INSERT vehicle_note_documents: insertar',
      'PERMISSIVE SELECT vehicle_note_documents: leer',
    ])
    expect(policyText('vehicle_note_documents: insertar')).toContain(
      "has_permission('logistics.document.write'::text)",
    )
    expect(sqlTrigger('trg_vehicle_note_documents_same_vehicle')).toMatchObject(
      { table: 'vehicle_note_documents' },
    )
    expect(probe.structure.linkTriggers).toEqual([
      'trg_vehicle_note_documents_same_vehicle',
    ])
  })

  it('el vínculo se lee con la nota: quien no ve la nota no ve sus documentos', () => {
    expect(probe.linkRead).toEqual({ advisorA: 1, advisorB: 0 })
  })

  it('borrar la nota (suave) NO borra el documento ni el vínculo; borrar el documento lo saca de lo visible', () => {
    expect(probe.afterNoteDelete).toEqual({
      documentAlive: true,
      linkThere: true,
    })
    expect(probe.linkedDocumentVisibleAfterDocDelete).toBe(0)
  })
})

// ── El texto de change_vehicle_state ─────────────────────────────────────────

const PREVIOUS = '20261003200000_flow_waits_evaluation.sql'
const CURRENT = '20261008100000_vehicle_notes.sql'
/** La que la redefine después de S1, desde su cuerpo: el umbral por requisito (paso 3a de chapería). */
const NEXT = '20261008130000_umbral_por_requisito.sql'
/** La última, desde el cuerpo del 3a: el documento vencido (paso 4 de chapería). */
const LAST = '20261008150000_documentos_vencidos.sql'
const HEAD = 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"('

function functionText(file: string): string {
  const sql = readMigration(file)
  const start = sql.indexOf(HEAD)
  expect(
    start,
    `${file} no define change_vehicle_state`,
  ).toBeGreaterThanOrEqual(0)
  return sql.slice(start, sql.indexOf('\n$$;', start))
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/** Subsecuencia común más larga: qué se quitó y qué se agregó entre dos cuerpos. */
function diffLines(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const added: string[] = []
  const removed: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      added.push(after[j]!)
      j++
    } else {
      removed.push(before[i]!)
      i++
    }
  }
  return { added, removed }
}

/** La ÚNICA línea vigente que S1 reemplaza: el insert en el historial gana `returning`. */
const REMOVED_BY_S1 = [
  '(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note);',
]

/** Todo lo que S1 agrega al cuerpo. */
const ADDED_BY_S1 = [
  'v_history_id     uuid;',
  '-- S1: la nota de la fase se guarda también en vehicle_notes (tope 2000, como',
  '-- el CHECK de la tabla): se rechaza ACÁ, antes de escribir nada, con un mensaje',
  '-- legible y no con el de una restricción que abortaría el movimiento a mitad.',
  "if p_note is not null and char_length(btrim(p_note, E' \\t\\r\\n')) > 2000 then",
  "raise exception 'La nota admite hasta 2000 caracteres.' using errcode = '23514';",
  'end if;',
  '(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note)',
  'returning id into v_history_id;',
  '',
  '-- S1: la nota que se escribe al cambiar de fase queda en vehicle_notes, vinculada a',
  '-- su fila del historial, y desde ahí se edita. vehicle_state_history.note y el',
  '-- audit_logs de abajo NO cambian: son la evidencia de lo que se escribió. El autor',
  '-- lo pone el trigger de la tabla (auth.uid()); sin nota (o en blanco) no hay fila.',
  "if p_note is not null and p_note ~ '\\S' then",
  'insert into public.vehicle_notes (vehicle_id, history_id, body)',
  "values (p_vehicle_id, v_history_id, btrim(p_note, E' \\t\\r\\n'));",
  'end if;',
]

describe('change_vehicle_state en S1: el cuerpo de E2 más la nota, y nada más', () => {
  const before = lines(functionText(PREVIOUS))
  const after = lines(functionText(CURRENT))
  const diff = diffLines(before, after)

  it('el cuerpo de partida es el vigente: S1 parte de E2, y la redefinen después la del umbral y (la última) la del vencido', () => {
    const definers = historyFiles().filter((f) =>
      readMigration(f).includes(HEAD),
    )
    expect(definers.at(-1)).toBe(LAST)
    expect(definers.at(-2)).toBe(NEXT)
    expect(definers.at(-3)).toBe(CURRENT)
    expect(definers.at(-4)).toBe(PREVIOUS)
  })

  it('se quita UNA línea (el insert en el historial, que gana `returning`) y nada más: gate de rol, requisitos, auditoría y notificación quedan', () => {
    expect(diff.removed).toEqual(REMOVED_BY_S1)
  })

  it('lo agregado es exactamente la lista literal', () => {
    // Como conjunto ordenado: `end if;` y las líneas en blanco están en lo agregado y en lo vigente.
    expect([...diff.added].sort()).toEqual([...ADDED_BY_S1].sort())
  })

  it('el rechazo por largo va ANTES de la primera escritura (el preview depende de que no se escriba antes de validar)', () => {
    const body = after.join('\n')
    const tooLong = body.indexOf("raise exception 'La nota admite hasta 2000")
    const firstWrite = body.indexOf('update public.vehicles')
    const historyInsert = body.indexOf(
      'insert into public.vehicle_state_history',
    )
    const noteInsert = body.indexOf('insert into public.vehicle_notes')
    const audit = body.indexOf('insert into public.audit_logs')
    expect(tooLong).toBeGreaterThan(0)
    expect(firstWrite).toBeGreaterThan(tooLong)
    // La nota va DESPUÉS del historial (necesita su id) y antes de la auditoría.
    expect(noteInsert).toBeGreaterThan(historyInsert)
    expect(audit).toBeGreaterThan(noteInsert)
  })

  it('misma firma, misma seguridad y repite su REVOKE estático a anon', () => {
    const text = functionText(CURRENT)
    expect(text).toContain(
      '"p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"',
    )
    expect(text).toContain('SECURITY DEFINER')
    expect(text).toContain('SET "search_path" TO \'public\'')
    const sql = readMigration(CURRENT)
    const sig = '"public"."change_vehicle_state"("uuid", "uuid", "text")'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
    expect(sql).toContain(`GRANT ALL ON FUNCTION ${sig} TO "authenticated";`)
  })

  it('el catálogo trae el cuerpo de la última que la define (la del vencido: la del umbral con una línea más, documentos-vencidos.sql-parity.test.ts; y ésa, S1 con una línea cambiada, umbral-por-requisito.sql-parity.test.ts)', () => {
    const sql = readMigration(LAST)
    const start = sql.indexOf(HEAD)
    const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
    const bodyEnd = sql.indexOf('\n$$;', start)
    expect(sqlFunction('change_vehicle_state').src.trim()).toBe(
      sql.slice(bodyStart, bodyEnd).trim(),
    )
  })
})
