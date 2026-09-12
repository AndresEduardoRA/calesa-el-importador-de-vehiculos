import { describe, expect, it } from 'vitest'

import { sqlFunction, sqlTrigger } from '../../../../test/sql-parity/catalog'

/**
 * Guarda de regresión de `20260912150000_document_types_client_visible_allowlist.sql`:
 * verifica contra el catálogo real que el trigger que bloquea
 * `vehicle_documents.is_client_visible = true` para un tipo de documento no
 * permitido siga existiendo y siga mirando
 * `document_types.is_client_visible_allowed`.
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json` — ver la cabecera de
 * `test/sql-parity/catalog.ts`.
 */

describe('vehicle_documents.is_client_visible respeta document_types.is_client_visible_allowed', () => {
  it('existe un trigger BEFORE INSERT OR UPDATE en vehicle_documents que lo bloquea', () => {
    const trigger = sqlTrigger('trg_vehicle_documents_client_visible_guard')
    expect(trigger.table).toBe('vehicle_documents')
    expect(trigger.timing).toBe('BEFORE')
    expect([...trigger.events].sort()).toEqual(['INSERT', 'UPDATE'])
    expect(trigger.execFunction).toBe('enforce_vehicle_document_client_visible')
    // Un trigger deshabilitado (`ALTER TABLE … DISABLE TRIGGER`) no aparece en
    // ningún `.sql` y deja la columna mutable igual que si no existiera.
    expect(trigger.enabled).toBe(true)

    const { src } = sqlFunction('enforce_vehicle_document_client_visible')
    expect(src).toMatch(/is_client_visible_allowed/)
    expect(src).toMatch(/document_type_id/)
    expect(src).toMatch(/raise exception/i)
  })
})
