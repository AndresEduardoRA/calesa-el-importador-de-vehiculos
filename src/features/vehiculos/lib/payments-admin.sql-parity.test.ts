import { describe, expect, it } from 'vitest'

import {
  pagosAdminProbe,
  readMigration,
  sqlPolicy,
  tablePoliciesWithoutLock,
} from '../../../../test/sql-parity/catalog'

/**
 * 20261008180000 (docs/DECISIONES.md, 2026-10-08, decisión del dueño): el admin
 * registra y edita pagos de vehículo como el owner; eliminar sigue siendo sólo del
 * owner. Es lo que hace coherente el acordeón «Pagos» de la ficha USA, que ya se
 * le mostraba al admin.
 *
 * Dos redes:
 *
 *  1. LA CONDUCTA (`test/sql-parity/pagos-admin-probe.ts`): cada caso corre como el
 *     actor (lo que hace PostgREST), dentro de un `BEGIN … ROLLBACK`. Antes de la
 *     migración la matriz era ésta misma salvo la fila del admin, que no podía
 *     insertar ni editar (0 filas).
 *  2. LA FORMA contra el catálogo: las cinco políticas de la tabla y nada más (una
 *     de DELETE o una `FOR ALL` nueva, con otro nombre, le devolvería al admin el
 *     borrado), y la rama del owner idéntica a la de antes.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const probe = pagosAdminProbe()

const ok = { sqlstate: null, rows: 1 }
const zero = { sqlstate: null, rows: 0 }
const rls = { sqlstate: '42501', rows: null }

const ADMIN_BRANCH =
  "((get_my_role() = 'admin'::user_role) AND (NOT COALESCE(( SELECT p.is_blocked\n   FROM profiles p\n  WHERE (p.id = auth.uid())), false))"

describe('pagos de vehículo: quién escribe (20261008180000)', () => {
  it('las premisas: el asesor ve el pago y los dos bloqueados lo están', () => {
    expect(probe.premise).toEqual({
      advisorSeesPayment: true,
      blockedAdminIsAdmin: true,
      blockedAdminIsBlocked: true,
      blockedAdvisorIsBlocked: true,
    })
  })

  it('el admin registra y edita (purpose y confirmación); a nombre de otro, eliminar y el borrado suave no', () => {
    expect(probe.admin).toEqual({
      insert: ok,
      insertAsOther: rls,
      updatePurpose: ok,
      updateConfirm: ok,
      softDelete: rls,
      // El PATCH sin filtro no lee la fila: lo frena la guarda deleted_at IS NULL de su rama.
      softDeleteAll: { sqlstate: '42501', touched: false },
      delete: zero,
    })
  })

  it('el owner, como antes: todo menos registrar a nombre de otro', () => {
    expect(probe.owner).toEqual({
      insert: ok,
      insertAsOther: rls,
      updatePurpose: ok,
      updateConfirm: ok,
      // Con WHERE, «leer» exige que la fila nueva siga visible (deleted_at IS NULL): ya era así.
      softDelete: rls,
      softDeleteAll: { sqlstate: null, touched: true },
      delete: ok,
    })
  })

  it('el admin bloqueado, el asesor que ve el pago y el asesor bloqueado: nada, como antes', () => {
    const denied = {
      insert: rls,
      insertAsOther: rls,
      updatePurpose: zero,
      updateConfirm: zero,
      softDelete: zero,
      softDeleteAll: { sqlstate: null, touched: false },
      delete: zero,
    }
    expect(probe.blockedAdmin).toEqual(denied)
    expect(probe.advisor).toEqual(denied)
    expect(probe.blockedAdvisor).toEqual(denied)
  })

  it('anon: sin GRANT, ni llega a la RLS', () => {
    expect(probe.anon).toEqual({
      insert: rls,
      insertAsOther: rls,
      updatePurpose: rls,
      updateConfirm: rls,
      softDelete: rls,
      softDeleteAll: { sqlstate: '42501', touched: false },
      delete: rls,
    })
  })

  it('el admin no lee ni un pago más: ya leía todos los vivos', () => {
    expect(probe.reads).toEqual({ total: 2, owner: 2, admin: 2, advisor: 2 })
  })

  it('la auditoría registra al admin como autor del alta y de la edición', () => {
    expect(probe.audit).toEqual({
      createdActor: 'admin',
      updatedActor: 'admin',
    })
  })

  it('el pago de chapería del admin mueve el % (300 nuevos + 200 marcados de 1.000)', () => {
    expect(probe.bodywork).toEqual({ paidPctBefore: 0, paidPctAfter: 50 })
  })
})

describe('pagos de vehículo: las políticas', () => {
  it('son cinco, y eliminar sigue siendo una sola política de DELETE', () => {
    expect(tablePoliciesWithoutLock('vehicle_payments')).toEqual([
      {
        name: 'vehicle_payments: editar admin y owner',
        command: 'UPDATE',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'vehicle_payments: eliminar solo owner',
        command: 'DELETE',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'vehicle_payments: insertar admin y owner',
        command: 'INSERT',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'vehicle_payments: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
      {
        name: 'vehicle_payments: vehículo fuera de la papelera',
        command: 'SELECT',
        permissive: 'RESTRICTIVE',
      },
    ])
  })

  it('eliminar y leer, sin cambios', () => {
    expect(sqlPolicy('vehicle_payments: eliminar solo owner')).toMatchObject({
      roles: ['authenticated'],
      using: "(get_my_role() = 'owner'::user_role)",
      withCheck: null,
    })
    expect(sqlPolicy('vehicle_payments: leer')).toMatchObject({
      roles: ['authenticated'],
      using:
        "((deleted_at IS NULL) AND ((get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])) OR can_access_lead(lead_id)))",
      withCheck: null,
    })
  })

  it('insertar: a su nombre, y la rama del owner es la de antes', () => {
    expect(sqlPolicy('vehicle_payments: insertar admin y owner')).toMatchObject(
      {
        roles: ['authenticated'],
        using: null,
        withCheck: `((created_by = auth.uid()) AND ((get_my_role() = 'owner'::user_role) OR ${ADMIN_BRANCH})))`,
      },
    )
  })

  it('editar: filas vivas; el admin no deja deleted_at puesto', () => {
    expect(sqlPolicy('vehicle_payments: editar admin y owner')).toMatchObject({
      roles: ['authenticated'],
      using: `((deleted_at IS NULL) AND ((get_my_role() = 'owner'::user_role) OR ${ADMIN_BRANCH})))`,
      withCheck: `((get_my_role() = 'owner'::user_role) OR ${ADMIN_BRANCH} AND (deleted_at IS NULL)))`,
    })
  })

  it('la migración es atómica y aborta sin la anterior del orden manual', () => {
    const sql = readMigration('20261008180000_pagos_admin.sql')
    expect(sql).toMatch(/^BEGIN;$/m)
    expect(sql).toMatch(/^COMMIT;$/m)
    expect(sql).toMatch(
      /to_regprocedure\('public\.vehicle_out_of_rule_expired_docs\(uuid\)'\) IS NULL/,
    )
    expect(sql).not.toMatch(/eliminar solo owner" ON/)
  })
})
