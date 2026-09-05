import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Guarda de regresión del cierre de escritura sobre leads
 * (`20260905000000_lead_write_scope.sql`): lee las migraciones del disco como
 * texto y verifica que el predicado nuevo (`can_write_lead()` — creador o
 * asesor con acceso vigente en `lead_advisors`, SIN mirar el rol) sea el que
 * de verdad gobierna cada camino de escritura cerrado, y que los caminos que
 * se dejaron a propósito sin tocar (cambiar etapa de oportunidad, editar/
 * eliminar interés en vehículo) sigan con su bypass de rol intacto.
 *
 * No necesita una base de datos levantada: mismo mecanismo que
 * `catalog-vehicle-options.sql-parity.test.ts` — toma la ÚLTIMA aparición de
 * cada política/función en orden de archivo (= orden cronológico), que es la
 * que queda vigente después de aplicar todas las migraciones en orden.
 */

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../../../supabase/migrations',
)

function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Última aparición de `CREATE POLICY "<name>" ... ;` en orden de archivo.
 * Las políticas de este repo son de una sola sentencia sin `;` embebido, así
 * que cortar en el primer `;` después del nombre es seguro.
 */
function extractPolicy(name: string): string {
  const pattern = new RegExp(
    `CREATE POLICY "${escapeRegExp(name)}"[\\s\\S]*?;`,
    'g',
  )
  let last: string | null = null
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(pattern)) {
      last = match[0]
    }
  }
  if (last == null) {
    throw new Error(
      `No se encontró CREATE POLICY "${name}" en ninguna migración de ${MIGRATIONS_DIR}. ¿Se renombró o se borró?`,
    )
  }
  return last
}

/** Última aparición del cuerpo (`AS $$...$$`) de una función `public.<name>`. */
function extractFunctionBody(functionName: string): string {
  const pattern = new RegExp(
    `CREATE OR REPLACE FUNCTION "public"\\."${functionName}"[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;`,
    'g',
  )
  let last: string | null = null
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    for (const match of sql.matchAll(pattern)) {
      last = match[1] ?? null
    }
  }
  if (last == null) {
    throw new Error(
      `No se encontró "CREATE OR REPLACE FUNCTION public.${functionName}" en ninguna migración de ${MIGRATIONS_DIR}. ¿Se renombró o se borró?`,
    )
  }
  return last
}

describe('can_write_lead() existe y no mira el rol', () => {
  it('el cuerpo compara created_by y lead_advisors.revoked_at, nunca profiles.role/get_my_role', () => {
    const body = extractFunctionBody('can_write_lead')
    expect(body).toMatch(/created_by\s*=\s*auth\.uid\(\)/)
    expect(body).toMatch(/lead_advisors/)
    expect(body).toMatch(/revoked_at\s+is\s+null/)
    expect(body).not.toMatch(/get_my_role/)
    expect(body).not.toMatch(/profiles\.role|\.role\s*=/)
  })
})

describe('leads.created_by es inmutable', () => {
  it('existe un trigger BEFORE UPDATE en leads que lo bloquea', () => {
    const files = migrationFiles()
    const allSql = files
      .map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'))
      .join('\n')
    expect(allSql).toMatch(
      /CREATE TRIGGER "trg_leads_lock_created_by" BEFORE UPDATE ON "public"\."leads"/,
    )
    const body = extractFunctionBody('lock_lead_created_by')
    expect(body).toMatch(
      /new\.created_by\s+is\s+distinct\s+from\s+old\.created_by/,
    )
    expect(body).toMatch(/raise exception/)
  })
})

describe('caminos de escritura cerrados: usan can_write_lead(), no get_my_role() ni can_access_lead()', () => {
  it('"leads: editar" — sin bypass de rol, con WITH CHECK', () => {
    const policy = extractPolicy('leads: editar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/get_my_role/)
    expect(policy).toMatch(/WITH CHECK/)
  })

  it('update_lead_phone(): el permiso viene de can_write_lead(), no de un chequeo de rol en el cuerpo', () => {
    const body = extractFunctionBody('update_lead_phone')
    expect(body).toMatch(/can_write_lead/)
    expect(body).not.toMatch(/get_my_role/)
  })

  it('"lead_phones: insertar con acceso" y "lead_phones: eliminar con acceso" — ambas can_write_lead, sin rol', () => {
    const insertPolicy = extractPolicy('lead_phones: insertar con acceso')
    expect(insertPolicy).toMatch(/can_write_lead/)
    expect(insertPolicy).not.toMatch(/get_my_role/)

    // El DELETE era exclusivo admin/owner — se abrió al mismo predicado, o
    // syncAuxPhones() no puede borrar el teléfono auxiliar de un lead propio.
    const deletePolicy = extractPolicy('lead_phones: eliminar con acceso')
    expect(deletePolicy).toMatch(/can_write_lead/)
    expect(deletePolicy).not.toMatch(/get_my_role/)
  })

  it('"follow_ups: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = extractPolicy('follow_ups: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('"follow_ups: editar"/"eliminar" — pierden SOLO la rama de rol; advisor_id/is_lead_owner intactos', () => {
    for (const name of ['follow_ups: editar', 'follow_ups: eliminar']) {
      const policy = extractPolicy(name)
      expect(policy).toMatch(/advisor_id[\s\S]*?"auth"\."uid"\(\)/)
      expect(policy).toMatch(/is_lead_owner/)
      expect(policy).not.toMatch(/get_my_role/)
    }
  })

  it('"opportunities: insertar" (policy) y create_opportunity() (el RPC que de verdad decide) usan can_write_lead', () => {
    // create_opportunity() es SECURITY DEFINER: su INSERT nunca pasa por la
    // policy de arriba. Si solo se hubiera tocado la policy, el cierre habría
    // sido cosmético — el chequeo real vive en el cuerpo del RPC.
    const policy = extractPolicy('opportunities: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)

    const rpcBody = extractFunctionBody('create_opportunity')
    expect(rpcBody).toMatch(/can_write_lead/)
    expect(rpcBody).not.toMatch(/can_access_lead/)
  })

  it('"lead_tag_assignments: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = extractPolicy('lead_tag_assignments: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('"lead_tag_assignments: eliminar" — hoy no miraba el lead; ahora exige can_write_lead además de la etiqueta propia', () => {
    const policy = extractPolicy('lead_tag_assignments: eliminar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).toMatch(/owner_id[\s\S]*?"auth"\."uid"\(\)/)
  })

  it('"vehicle_interests: insertar" — can_write_lead en vez de can_access_lead', () => {
    const policy = extractPolicy('vehicle_interests: insertar')
    expect(policy).toMatch(/can_write_lead/)
    expect(policy).not.toMatch(/can_access_lead/)
  })

  it('share_lead()/unshare_lead() — pierden la rama admin/owner entera, queda solo is_lead_owner()', () => {
    for (const name of ['share_lead', 'unshare_lead']) {
      const body = extractFunctionBody(name)
      expect(body).toMatch(/is_lead_owner/)
      expect(body).not.toMatch(/get_my_role/)
      expect(body).not.toMatch(/'admin'/)
    }
  })

  it("transfer_lead_ownership() — pierde 'admin', conserva 'owner' (asimetría deliberada con share/unshare)", () => {
    const body = extractFunctionBody('transfer_lead_ownership')
    expect(body).toMatch(/is_lead_owner/)
    // Sigue usando get_my_role() (para la rama v_caller_role <> 'owner') y
    // menciona 'admin' en la validación del ASESOR DESTINO (no del llamante:
    // "v_target.role not in ('advisor','admin','owner')") — por eso el
    // assert es sobre la forma exacta del chequeo del llamante, no sobre la
    // ausencia total de esas palabras en el cuerpo.
    expect(body).toMatch(/v_caller_role\s*<>\s*'owner'/)
    expect(body).not.toMatch(/v_caller_role\s+not\s+in\s*\(\s*'admin'/)
  })
})

describe('caminos que NO se tocaron (decisión explícita) — conservan su bypass de rol', () => {
  it('"opportunities: editar"/"eliminar" (cambiar etapa) — admin/owner sigue vigente', () => {
    for (const name of ['opportunities: editar', 'opportunities: eliminar']) {
      const policy = extractPolicy(name)
      expect(policy).toMatch(/get_my_role/)
    }
  })

  it('"vehicle_interests: editar"/"eliminar" — admin/owner sigue vigente', () => {
    for (const name of [
      'vehicle_interests: editar',
      'vehicle_interests: eliminar',
    ]) {
      const policy = extractPolicy(name)
      expect(policy).toMatch(/get_my_role/)
    }
  })

  it('can_access_lead() no cambió: sigue siendo el predicado de LECTURA con su bypass', () => {
    const body = extractFunctionBody('can_access_lead')
    expect(body).toMatch(/get_my_role|role.*in.*'admin'/)
    expect(body).toMatch(/lead_advisors/)
  })
})
