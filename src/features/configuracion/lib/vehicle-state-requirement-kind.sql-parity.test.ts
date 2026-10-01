import { describe, expect, it } from 'vitest'

import {
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import { FLOW_FIELDS } from './flow-fields'

/**
 * A5a de `docs/repuestos-y-flujos.md` (§2, §12):
 * `vehicle_state_requirements` admite requisitos `kind = 'field'` (un dato
 * cargado) además de los `kind = 'document'` de siempre. Esta red congela las
 * piezas que un refactor podría aflojar en silencio:
 *
 * - el catálogo de `field_key` válidos (un agregado/borrado de clave tiene
 *   que ser una decisión explícita, visible acá, no un efecto de borde);
 * - el trigger que lo hace cumplir (la política de escritura es `FOR ALL`,
 *   así que el trigger —no la RPC— es la única puerta real);
 * - que la auditoría de `set_state_requirement_blocking`/
 *   `remove_state_requirement` siga coalesciendo el nombre (antes de A5a daba
 *   NULL para una fila sin `document_type_id`);
 * - que `logistics_chain_summary`/`logistics_document_coverage` sigan
 *   dejando afuera una fila sin `document_type_id` de sus conteos.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`.
 */

describe('vehicle_state_requirements admite requisitos de dato (A5a)', () => {
  it('configuracion/lib/flow-fields.ts coincide exactamente con _vehicle_state_requirement_fields() (claves y etiquetas)', () => {
    const { src } = sqlFunction('_vehicle_state_requirement_fields')
    const matches = [...src.matchAll(/'([a-z_.]+)'\s*,\s*'([^']*)'/g)]
    const sqlPairs = matches.map((m) => [m[1], m[2]])
    const tsPairs = FLOW_FIELDS.map((f) => [f.fieldKey, f.label])

    expect(new Set(sqlPairs.map((p) => p.join('\u0000')))).toEqual(
      new Set(tsPairs.map((p) => p.join('\u0000'))),
    )
    expect(sqlPairs).toHaveLength(tsPairs.length)
  })

  it('existe un trigger BEFORE INSERT OR UPDATE que valida field_key y allowed_mime_types', () => {
    const trigger = sqlTrigger('trg_vehicle_state_requirements_shape_guard')
    expect(trigger.table).toBe('vehicle_state_requirements')
    expect(trigger.timing).toBe('BEFORE')
    expect([...trigger.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(trigger.execFunction).toBe('enforce_vehicle_state_requirement_shape')
    expect(trigger.enabled).toBe(true)

    const { src } = sqlFunction('enforce_vehicle_state_requirement_shape')
    expect(src).toMatch(/_vehicle_state_requirement_fields/)
    expect(src).toMatch(/allowed_mime_types/)
    expect(src).toMatch(/vehicle-files/)
    expect(src).toMatch(/raise exception/i)
  })

  it('kind, document_type_id y field_key son mutuamente consistentes por CHECK', () => {
    expect(
      sqlCheckConstraint('vehicle_state_requirements_kind_check').definition,
    ).toMatch(/kind = ANY/)
    expect(
      sqlCheckConstraint('vehicle_state_requirements_document_type_id_check')
        .definition,
    ).toMatch(/document_type_id/)
    expect(
      sqlCheckConstraint('vehicle_state_requirements_field_key_check')
        .definition,
    ).toMatch(/field_key/)
  })

  it('set_state_requirement_blocking y remove_state_requirement coalescen el nombre auditado', () => {
    expect(sqlFunction('set_state_requirement_blocking').src).toMatch(
      /coalesce\(v_doc_name/,
    )
    expect(sqlFunction('remove_state_requirement').src).toMatch(
      /coalesce\(v_doc_name/,
    )
  })

  it('logistics_chain_summary y logistics_document_coverage dejan afuera un requisito sin document_type_id', () => {
    expect(sqlFunction('logistics_chain_summary').src).toMatch(
      /document_type_id is not null/,
    )
    expect(sqlFunction('logistics_document_coverage').src).toMatch(
      /document_type_id is not null/,
    )
  })
})
