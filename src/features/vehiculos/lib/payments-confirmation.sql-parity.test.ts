import { describe, expect, it } from 'vitest'

import {
  pagosConfirmacionProbe,
  readMigration,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * 20261008190000 (docs/DECISIONES.md, 2026-10-08): quién y cuándo confirmó un pago de
 * vehículo lo estampa la base (`trg_vehicle_payments_confirmation`), nunca la pantalla ni
 * la action. Quién PUEDE confirmar sigue siendo la RLS de 20261008180000 (owner y admin no
 * bloqueado): la sonda lo mide por rol.
 *
 * Dos redes:
 *
 *  1. LA CONDUCTA (`test/sql-parity/pagos-confirmacion-probe.ts`): cada caso corre como el
 *     actor (lo que hace PostgREST), dentro de un `BEGIN … ROLLBACK`, y mira el sello de la
 *     fila (`by` / `at`) después.
 *  2. LA FORMA contra el catálogo y el texto de la migración: el trigger y su función, sin
 *     EXECUTE para nadie salvo service_role, y que la migración no toque ninguna fila.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = pagosConfirmacionProbe()

const confirmed = (by: string) => ({ sqlstate: null, rows: 1, by, at: 'now' })
const unstamped = { sqlstate: null, rows: 1, by: null, at: 'null' }
const kept = { sqlstate: null, rows: 1, by: 'owner', at: 'other' }
/** Quien no puede escribir: 0 filas y el sello de siempre (el pendiente sigue sin sello). */
const denied0 = { sqlstate: null, rows: 0, by: null, at: 'null' }
const deniedConfirmed0 = { sqlstate: null, rows: 0, by: 'owner', at: 'other' }
const rls = { sqlstate: '42501', rows: null, by: null, at: 'absent' }

/** Lo que cada rol que PUEDE escribir (owner y admin) deja en la fila, con su nombre. */
function writerCases(me: 'owner' | 'admin') {
  return {
    // «Confirmado» en el alta: el sello es de quien registra, ahora.
    insertConfirmed: confirmed(me),
    // Sin confirmar: sin sello.
    insertPending: unstamped,
    // Falsear el sello en el alta: la base lo pisa con el de quien escribe.
    insertForged: confirmed(me),
    // Confirmar un pendiente: el sello es de quien confirma, ahora.
    confirmPending: confirmed(me),
    // Falsear el sello en el mismo UPDATE que confirma: lo pisa.
    confirmForged: confirmed(me),
    // Falsear el sello sin confirmar: no queda nada.
    forgeUnconfirmed: unstamped,
    // Falsear el autor de un pago ya confirmado: el sello de antes no se mueve.
    forgeConfirmed: kept,
    // Confirmar de nuevo uno confirmado: el sello de antes no se mueve (idempotente).
    reconfirm: kept,
    // Desconfirmar (la pantalla no lo ofrece; la base lo permite): se limpia.
    unconfirm: unstamped,
    // Un pago viejo confirmado sin autor (de antes del trigger) sigue sin autor: no es retroactivo.
    legacyReconfirm: unstamped,
  }
}

describe('confirmar un pago de vehículo (20261008190000)', () => {
  it('las premisas: el asesor ve el pago, los bloqueados lo están y el pago viejo no tiene autor', () => {
    expect(probe.premise).toEqual({
      advisorSeesPayment: true,
      blockedAdminIsBlocked: true,
      blockedAdvisorIsBlocked: true,
      legacyHasNoAuthor: true,
    })
  })

  it('el owner: el sello es suyo y no se falsea', () => {
    expect(probe.owner).toEqual(writerCases('owner'))
  })

  it('el admin: el sello es suyo y no se falsea', () => {
    expect(probe.admin).toEqual(writerCases('admin'))
  })

  it('el admin bloqueado, el asesor y el asesor bloqueado: la base lo niega, como antes', () => {
    const denied = {
      insertConfirmed: rls,
      insertPending: rls,
      insertForged: rls,
      confirmPending: denied0,
      confirmForged: denied0,
      forgeUnconfirmed: denied0,
      forgeConfirmed: deniedConfirmed0,
      reconfirm: deniedConfirmed0,
      unconfirm: deniedConfirmed0,
      legacyReconfirm: denied0,
    }
    expect(probe.blockedAdmin).toEqual(denied)
    expect(probe.advisor).toEqual(denied)
    expect(probe.blockedAdvisor).toEqual(denied)
  })

  it('anon: sin GRANT, ni llega a la RLS', () => {
    const anonRls = { sqlstate: '42501', rows: null }
    expect(probe.anon).toEqual({
      insertConfirmed: rls,
      insertPending: rls,
      insertForged: rls,
      confirmPending: { ...anonRls, by: null, at: 'null' },
      confirmForged: { ...anonRls, by: null, at: 'null' },
      forgeUnconfirmed: { ...anonRls, by: null, at: 'null' },
      forgeConfirmed: { ...anonRls, by: 'owner', at: 'other' },
      reconfirm: { ...anonRls, by: 'owner', at: 'other' },
      unconfirm: { ...anonRls, by: 'owner', at: 'other' },
      legacyReconfirm: { ...anonRls, by: null, at: 'null' },
    })
  })

  it('sin sesión (service_role, psql, el seed): sólo se completan los nulos y no se pisa lo escrito', () => {
    expect(probe.noSession).toEqual({
      // Confirmado sin autor: la fecha se completa, el autor queda NULL (no hay auth.uid()).
      insertWithoutAuthor: { by: null, at: 'now' },
      // Confirmado con autor y fecha propios: se respetan.
      insertWithAuthor: { by: 'owner', at: 'other' },
      // Sin confirmar con sello: el sello se borra.
      insertPendingWithStamp: { by: null, at: 'null' },
      unconfirmClears: { by: null, at: 'null' },
    })
  })

  it('confirmar dos veces: el segundo UPDATE no toca nada, no cambia el sello y no deja otra auditoría', () => {
    expect(probe.twice).toEqual({
      firstRows: 1,
      secondRows: 0,
      stampAfter: { by: 'admin', at: 'now' },
      updatedAudits: 1,
    })
  })

  it('la auditoría nombra a quien confirmó y la fila ya lleva el sello', () => {
    expect(probe.audit).toEqual({
      actor: 'admin',
      oldIsConfirmed: 'false',
      newIsConfirmed: 'true',
      newConfirmedBy: 'admin',
    })
  })

  it('confirmar un pago de chapería de 300 sobre 1.000 mueve el % de 0 a 30', () => {
    expect(probe.bodywork).toEqual({ paidPctBefore: 0, paidPctAfter: 30 })
  })

  it('la función del trigger no la ejecuta nadie salvo service_role', () => {
    expect(probe.functionExecute).toEqual({
      anon: false,
      authenticated: false,
      serviceRole: true,
    })
  })
})

describe('confirmar un pago: la forma en el catálogo y en la migración', () => {
  it('es un trigger BEFORE INSERT OR UPDATE de vehicle_payments que cubre las tres columnas', () => {
    expect(sqlTrigger('trg_vehicle_payments_confirmation')).toMatchObject({
      table: 'vehicle_payments',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'stamp_vehicle_payment_confirmation',
      enabled: true,
    })
    const sql = readMigration('20261008190000_pagos_confirmacion.sql')
    // Si sólo mirara is_confirmed, un UPDATE de confirmed_by a secas lo falsearía.
    expect(sql).toMatch(
      /BEFORE INSERT OR UPDATE OF is_confirmed, confirmed_by, confirmed_at ON public\.vehicle_payments/,
    )
  })

  it('la función es SECURITY INVOKER (auth.uid() es el de quien escribe) y con search_path = public', () => {
    expect(sqlFunction('stamp_vehicle_payment_confirmation')).toMatchObject({
      securityDefiner: false,
      config: ['search_path=public'],
    })
  })

  it('la migración es atómica, aborta sin la anterior y no toca ninguna fila existente', () => {
    const sql = readMigration('20261008190000_pagos_confirmacion.sql')
    expect(sql).toMatch(/^BEGIN;$/m)
    expect(sql).toMatch(/^COMMIT;$/m)
    expect(sql).toMatch(/policyname = 'vehicle_payments: editar admin y owner'/)
    // Sin los comentarios de cabecera (que citan SELECT de verificación): ninguna sentencia de datos.
    const code = sql
      .split('\n')
      .filter((l) => !l.trimStart().startsWith('--'))
      .join('\n')
    expect(code).not.toMatch(/\b(INSERT\s+INTO|DELETE\s+FROM|TRUNCATE)\b/i)
    expect(code).not.toMatch(/\bUPDATE\s+public\./i)
    expect(code).not.toMatch(/\b(CREATE|ALTER|DROP)\s+POLICY\b/i)
  })
})
