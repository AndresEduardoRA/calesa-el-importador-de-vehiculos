import { describe, expect, it } from 'vitest'

import {
  sqlCheckConstraint,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * A5b de `docs/repuestos-y-flujos.md` (§2.2, §2.3, §2.5, §12):
 * `change_vehicle_state()` evalúa de verdad cantidad, formato y dato — no
 * sólo existencia. Esta red congela lo que un refactor podría aflojar en
 * silencio:
 *
 * - el mensaje byte a byte para un requisito con la forma de hoy (`Faltan
 *   documentos obligatorios para "X": A, B`), y los dos mensajes nuevos
 *   (sólo dato, documento + dato);
 * - la decisión de `mime_type`/`storage_path` NULL (documentos viejos)
 *   nunca excluidos de un conteo (docs/DECISIONES.md, A5b);
 * - la decisión de `allowed_mime_types = '{}'` rechazada, no normalizada;
 * - los arreglos al trigger de A5a (SECURITY DEFINER, NULL del bucket =
 *   acepta cualquiera);
 * - que `logistics_inbox_facts()` fusione los datos faltantes a
 *   `missing_blocking_docs`.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`.
 */
describe('change_vehicle_state evalúa cantidad, formato y dato (A5b)', () => {
  it('misma firma que antes de A5b: (p_vehicle_id uuid, p_to_state_id uuid, p_note text)', () => {
    const { args } = sqlFunction('change_vehicle_state')
    expect(args).toBe('p_vehicle_id uuid, p_to_state_id uuid, p_note text')
  })

  it('el mensaje para un requisito con la forma de hoy queda byte a byte igual', () => {
    const { src } = sqlFunction('change_vehicle_state')
    expect(src).toContain(
      'Faltan documentos obligatorios para "%": %\', v_dest.name, v_missing_docs',
    )
  })

  it('agrega los dos mensajes nuevos: sólo dato, y documento + dato', () => {
    const { src } = sqlFunction('change_vehicle_state')
    expect(src).toContain(
      'Faltan datos obligatorios para "%": %\', v_dest.name, v_missing_fields',
    )
    expect(src).toContain(
      'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %\', v_dest.name, v_missing_docs, v_missing_fields',
    )
  })

  it('detalla cantidad, formato y tope en ese orden de prioridad', () => {
    const { src } = sqlFunction('change_vehicle_state')
    expect(src).toMatch(/hay %s, máx\. %s/)
    expect(src).toMatch(/sólo %s/)
    expect(src).toMatch(/%s de %s/)
  })

  it('mime_type NULL de vehicle_documents cuenta para cualquier allowed_mime_types (documentos viejos)', () => {
    const { src } = sqlFunction('change_vehicle_state')
    expect(src).toMatch(
      /allowed_mime_types is null\s+or vd\.mime_type is null\s+or vd\.mime_type = any\(req\.allowed_mime_types\)/,
    )
  })

  it('evalúa datos vía _vehicle_field_is_set, sólo requisitos kind = field bloqueantes', () => {
    const { src } = sqlFunction('change_vehicle_state')
    expect(src).toMatch(/kind = 'field'/)
    // Con el umbral del requisito desde 20261008130000 (umbral-por-requisito.sql-parity.test.ts).
    expect(src).toMatch(
      /_vehicle_field_is_set\(p_vehicle_id, req\.field_key, req\.threshold_pct\)/,
    )
  })

  it('_vehicle_field_is_set es SECURITY INVOKER (20261001170000) y filtra deleted_at', () => {
    const fn = sqlFunction('_vehicle_field_is_set')
    expect(fn.securityDefiner).toBe(false)
    expect(fn.src).toMatch(/deleted_at is null/i)
  })

  it("allowed_mime_types = '{}' se rechaza por CHECK, no se normaliza", () => {
    const { definition } = sqlCheckConstraint(
      'vehicle_state_requirements_allowed_mime_types_check',
    )
    expect(definition).toMatch(/cardinality/)
  })

  it('enforce_vehicle_state_requirement_shape es SECURITY DEFINER (A5b) y NULL del bucket acepta cualquier formato', () => {
    const fn = sqlFunction('enforce_vehicle_state_requirement_shape')
    expect(fn.securityDefiner).toBe(true)
    // La condición vieja comparaba contra COALESCE(v_bucket_mimes, '{}') —
    // eso volvía NULL en "ninguno". A5b la saca: el rechazo sólo corre si
    // v_bucket_mimes de verdad no es null.
    expect(fn.src).not.toMatch(/coalesce\(v_bucket_mimes/i)
    expect(fn.src).toMatch(/v_bucket_mimes is not null/i)
  })

  it('logistics_inbox_facts fusiona los datos faltantes a missing_blocking_docs, sin agregar una columna', () => {
    const { src } = sqlFunction('logistics_inbox_facts')
    expect(src).toMatch(/missing_fields/)
    expect(src).toMatch(
      /coalesce\(m\.docs, '\{\}'::text\[\]\) \|\| coalesce\(mf\.labels, '\{\}'::text\[\]\)/,
    )
  })
})
