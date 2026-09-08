import { describe, expect, it } from 'vitest'

import {
  policyText,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'

/**
 * Guarda de regresión del cierre de escritura sobre leads
 * (`20260905000000_lead_write_scope.sql`, hoy dentro del squash): verifica
 * contra la RLS real que el predicado nuevo (`can_write_lead()` — creador o
 * asesor con acceso vigente en `lead_advisors`, SIN mirar el rol) sea el que de
 * verdad gobierna cada camino de escritura cerrado, y que los caminos que se
 * dejaron a propósito sin tocar (cambiar etapa de oportunidad, editar/eliminar
 * interés en vehículo) sigan con su bypass de rol intacto.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

describe('can_write_lead() existe y no mira el rol', () => {
  it('el cuerpo compara created_by y lead_advisors.revoked_at, nunca profiles.role/get_my_role', () => {
    const { src } = sqlFunction('can_write_lead')
    expect(src).toMatch(/created_by\s*=\s*auth\.uid\(\)/)
    expect(src).toMatch(/lead_advisors/)
    expect(src).toMatch(/revoked_at\s+is\s+null/)
    expect(src).not.toMatch(/get_my_role/)
    expect(src).not.toMatch(/profiles\.role|\.role\s*=/)
  })
})

describe('leads.created_by es inmutable', () => {
  it('existe un trigger BEFORE UPDATE en leads que lo bloquea', () => {
    const trigger = sqlTrigger('trg_leads_lock_created_by')
    expect(trigger.table).toBe('leads')
    expect(trigger.timing).toBe('BEFORE')
    expect(trigger.events).toEqual(['UPDATE'])
    expect(trigger.execFunction).toBe('lock_lead_created_by')
    // Un trigger deshabilitado (`ALTER TABLE … DISABLE TRIGGER`) no aparece en
    // ningún `.sql` y deja la columna mutable igual que si no existiera.
    expect(trigger.enabled).toBe(true)

    const { src } = sqlFunction('lock_lead_created_by')
    expect(src).toMatch(
      /new\.created_by\s+is\s+distinct\s+from\s+old\.created_by/,
    )
    expect(src).toMatch(/raise exception/)
  })
})

describe('caminos de escritura cerrados: usan can_write_lead(), no get_my_role() ni can_access_lead()', () => {
  it('"leads: editar" — sin bypass de rol, con WITH CHECK', () => {
    const policy = sqlPolicy('leads: editar')
    expect(policy.using).toMatch(/can_write_lead/)
    expect(policy.using).not.toMatch(/get_my_role/)
    // El WITH CHECK es la mitad que impide mover una fila FUERA del alcance
    // propio; sin él "editar" cierra la entrada y deja abierta la salida.
    expect(policy.withCheck).not.toBeNull()
    expect(policy.withCheck).toMatch(/can_write_lead/)
    expect(policy.withCheck).not.toMatch(/get_my_role/)
  })

  it('update_lead_phone(): el permiso viene de can_write_lead(), no de un chequeo de rol en el cuerpo', () => {
    const { src } = sqlFunction('update_lead_phone')
    expect(src).toMatch(/can_write_lead/)
    expect(src).not.toMatch(/get_my_role/)
  })

  it('"lead_phones: insertar con acceso" y "lead_phones: eliminar con acceso" — ambas can_write_lead, sin rol', () => {
    const insertPolicy = policyText('lead_phones: insertar con acceso')
    expect(insertPolicy).toMatch(/can_write_lead/)
    expect(insertPolicy).not.toMatch(/get_my_role/)

    // El DELETE era exclusivo admin/owner — se abrió al mismo predicado, o
    // syncAuxPhones() no puede borrar el teléfono auxiliar de un lead propio.
    const deletePolicy = policyText('lead_phones: eliminar con acceso')
    expect(deletePolicy).toMatch(/can_write_lead/)
    expect(deletePolicy).not.toMatch(/get_my_role/)
  })

  it('"follow_ups: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = policyText('follow_ups: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('"follow_ups: editar"/"eliminar" — pierden SOLO la rama de rol; advisor_id/is_lead_owner intactos', () => {
    for (const name of ['follow_ups: editar', 'follow_ups: eliminar']) {
      const policy = policyText(name)
      expect(policy).toMatch(/advisor_id\s*=\s*auth\.uid\(\)/)
      expect(policy).toMatch(/is_lead_owner/)
      expect(policy).not.toMatch(/get_my_role/)
    }
  })

  it('"opportunities: insertar" (policy) y create_opportunity() (el RPC que de verdad decide) usan can_write_lead', () => {
    // create_opportunity() es SECURITY DEFINER: su INSERT nunca pasa por la
    // policy de arriba. Si solo se hubiera tocado la policy, el cierre habría
    // sido cosmético — el chequeo real vive en el cuerpo del RPC.
    const policy = policyText('opportunities: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)

    const { src } = sqlFunction('create_opportunity')
    expect(src).toMatch(/can_write_lead/)
    expect(src).not.toMatch(/can_access_lead/)
  })

  it('"lead_tag_assignments: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = policyText('lead_tag_assignments: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('"lead_tag_assignments: eliminar" — hoy no miraba el lead; ahora exige can_write_lead además de la etiqueta propia', () => {
    const policy = policyText('lead_tag_assignments: eliminar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).toMatch(/owner_id\s*=\s*auth\.uid\(\)/)
  })

  it('"vehicle_interests: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = policyText('vehicle_interests: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('share_lead()/unshare_lead() — pierden la rama admin/owner entera, queda solo is_lead_owner()', () => {
    for (const name of ['share_lead', 'unshare_lead']) {
      const { src } = sqlFunction(name)
      expect(src).toMatch(/is_lead_owner/)
      expect(src).not.toMatch(/get_my_role/)
      expect(src).not.toMatch(/'admin'/)
    }
  })

  it("transfer_lead_ownership() — pierde 'admin', conserva 'owner' (asimetría deliberada con share/unshare)", () => {
    const { src } = sqlFunction('transfer_lead_ownership')
    expect(src).toMatch(/is_lead_owner/)
    // Sigue usando get_my_role() (para la rama v_caller_role <> 'owner') y
    // menciona 'admin' en la validación del ASESOR DESTINO (no del llamante:
    // "v_target.role not in ('advisor','admin','owner')") — por eso el
    // assert es sobre la forma exacta del chequeo del llamante, no sobre la
    // ausencia total de esas palabras en el cuerpo.
    expect(src).toMatch(/v_caller_role\s*<>\s*'owner'/)
    expect(src).not.toMatch(/v_caller_role\s+not\s+in\s*\(\s*'admin'/)
  })
})

describe('caminos que NO se tocaron (decisión explícita) — conservan su bypass de rol', () => {
  it('"opportunities: editar"/"eliminar" (cambiar etapa) — admin/owner sigue vigente', () => {
    for (const name of ['opportunities: editar', 'opportunities: eliminar']) {
      expect(policyText(name)).toMatch(/get_my_role/)
    }
  })

  it('"vehicle_interests: editar"/"eliminar" — admin/owner sigue vigente', () => {
    for (const name of [
      'vehicle_interests: editar',
      'vehicle_interests: eliminar',
    ]) {
      expect(policyText(name)).toMatch(/get_my_role/)
    }
  })

  it('can_access_lead() no cambió: sigue siendo el predicado de LECTURA con su bypass', () => {
    const { src } = sqlFunction('can_access_lead')
    expect(src).toMatch(/get_my_role|role.*in.*'admin'/)
    expect(src).toMatch(/lead_advisors/)
  })
})
