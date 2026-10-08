import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'

/**
 * A6 de `docs/repuestos-y-flujos.md` (§2.1, §2.4, §2.5, §12):
 * `add_state_requirement` gana `kind`/`field_key`/`min_files`/`max_files`/
 * `allowed_mime_types` (DROP + CREATE, nunca una segunda sobrecarga), y nace
 * `set_state_requirement_shape` para editar cantidad/formato de un requisito
 * documental ya creado. Esta red congela lo que un refactor podría aflojar
 * en silencio:
 *
 * - la firma nueva de `add_state_requirement` (9 parámetros);
 * - los mensajes legibles ANTES del CHECK/UNIQUE crudo (kind inválido,
 *   identificador exigido por kind, min>max, formatos vacío, duplicado por
 *   `document_type_id` o por `field_key` según corresponda);
 * - que `add_state_requirement` audite con el mismo `coalesce`/consulta a
 *   `_vehicle_state_requirement_fields()` que ya tienen
 *   `set_state_requirement_blocking`/`remove_state_requirement` desde A5a;
 * - que `set_state_requirement_shape` rechace editar un requisito `kind =
 *   'field'` y compare con `IS NOT DISTINCT FROM` antes de auditar (si no
 *   cambió nada, no escribe fila).
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`.
 */

describe('add_state_requirement admite kind/field_key/min_files/max_files/allowed_mime_types (A6)', () => {
  it('firma nueva: 9 parámetros, con kind justo después de state_id (y el umbral al final desde 20261008130000)', () => {
    const { args } = sqlFunction('add_state_requirement')
    expect(args).toBe(
      'p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric',
    )
  })

  it('valida kind, el identificador exigido por kind, min<=max y mime no vacío antes del CHECK crudo', () => {
    const { src } = sqlFunction('add_state_requirement')
    expect(src).toMatch(/El tipo de requisito tiene que ser/)
    expect(src).toMatch(/Elegí qué documento pide este requisito/)
    expect(src).toMatch(/Elegí qué dato pide este requisito/)
    expect(src).toMatch(/El mínimo tiene que ser 1 o más/)
    expect(src).toMatch(/El máximo no puede ser menor que el mínimo/)
    expect(src).toMatch(/Elegí al menos un formato/)
  })

  it('el duplicado se compara por document_type_id en la rama documento y por field_key en la rama dato', () => {
    const { src } = sqlFunction('add_state_requirement')
    expect(src).toMatch(/state_id = p_state_id and document_type_id = v_doc_id/)
    expect(src).toMatch(/state_id = p_state_id and field_key = v_field_key/)
  })

  it('audita state_requirement_created con el nombre coalesceado (documento o catálogo de campos)', () => {
    const { src } = sqlFunction('add_state_requirement')
    expect(src).toMatch(/_vehicle_state_requirement_fields/)
    expect(src).toMatch(/v_doc_name \|\| ' → ' \|\| v_state_name/)
    expect(src).toMatch(/state_requirement_created/)
  })

  it('un dato nunca guarda cantidad ni formato, sin importar lo que mande el caller', () => {
    const { src } = sqlFunction('add_state_requirement')
    expect(src).toMatch(
      /v_min_files := 1;\s*\n\s*v_max_files := null;\s*\n\s*v_mimes\s*:= null;/,
    )
  })

  it('gate: has_permission(logistics.state_config.write)', () => {
    expect(sqlFunction('add_state_requirement').src).toMatch(
      /has_permission\('logistics\.state_config\.write'\)/,
    )
  })
})

describe('set_state_requirement_shape reemplaza min_files/max_files/allowed_mime_types (A6)', () => {
  it('firma: id + los tres campos de forma, sin kind/document_type_id/field_key', () => {
    const { args } = sqlFunction('set_state_requirement_shape')
    expect(args).toBe(
      'p_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[]',
    )
  })

  it('rechaza editar un requisito kind = field', () => {
    expect(sqlFunction('set_state_requirement_shape').src).toMatch(
      /kind <> 'document'/,
    )
  })

  it('valida min<=max y mime no vacío antes del CHECK crudo, igual que add_state_requirement', () => {
    const { src } = sqlFunction('set_state_requirement_shape')
    expect(src).toMatch(/El mínimo tiene que ser 1 o más/)
    expect(src).toMatch(/El máximo no puede ser menor que el mínimo/)
    expect(src).toMatch(/Elegí al menos un formato/)
  })

  it('reemplazo completo: compara con IS NOT DISTINCT FROM y no audita si no cambió nada', () => {
    const { src } = sqlFunction('set_state_requirement_shape')
    expect(src).toMatch(/is not distinct from p_max_files/)
    expect(src).toMatch(/is not distinct from p_allowed_mime_types/)
    expect(src).toMatch(/return;\s*-- sin cambio real/)
  })

  it('audita state_requirement_updated con old_data/new_data del mismo nombre coalesceado', () => {
    const { src } = sqlFunction('set_state_requirement_shape')
    expect(src).toMatch(/state_requirement_updated/)
    expect(src).toMatch(/coalesce\(v_doc_name, '\?'\)/)
  })

  it('gate: has_permission(logistics.state_config.write)', () => {
    expect(sqlFunction('set_state_requirement_shape').src).toMatch(
      /has_permission\('logistics\.state_config\.write'\)/,
    )
  })
})
