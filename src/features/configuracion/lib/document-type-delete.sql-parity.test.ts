import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'

const DELETE_DOCUMENT_TYPE = 'delete_document_type'
const REFERENCE_COUNTS = 'get_document_type_reference_counts'

describe('SQL: borrar un tipo de documento sólo cuando está totalmente huérfano', () => {
  it('usa el permiso del catálogo y los candados de sesión', () => {
    const { src } = sqlFunction(DELETE_DOCUMENT_TYPE)
    const permission = src.indexOf('has_permission')

    expect(src.indexOf('assert_authenticated')).toBeLessThan(permission)
    expect(src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(src).toMatch(/has_permission\('logistics\.catalog\.write'\)/)
    expect(src).not.toMatch(/logistics\.state_config\.write/)
  })

  it('bloquea la fila antes de contar las dos referencias', () => {
    const { src } = sqlFunction(DELETE_DOCUMENT_TYPE)
    const lock = src.indexOf('for update')

    expect(lock).toBeGreaterThanOrEqual(0)
    expect(lock).toBeLessThan(src.indexOf('vehicle_state_requirements'))
    expect(lock).toBeLessThan(src.indexOf('vehicle_documents'))
    expect(src).toMatch(/where document_type_id = p_id/)
  })

  it('cuenta también documentos borrados suavemente', () => {
    const { src } = sqlFunction(DELETE_DOCUMENT_TYPE)
    const documentCheck = src.slice(
      src.indexOf('from public.vehicle_documents'),
      src.indexOf('insert into public.audit_logs'),
    )

    expect(documentCheck).not.toMatch(/deleted_at/)
  })

  it('audita antes del delete con el verbo de borrado', () => {
    const { src } = sqlFunction(DELETE_DOCUMENT_TYPE)
    const audit = src.indexOf('insert into public.audit_logs')
    const deletion = src.indexOf('delete from public.document_types')

    expect(audit).toBeGreaterThanOrEqual(0)
    expect(audit).toBeLessThan(deletion)
    expect(src).toMatch(/'document_type_deleted'/)
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    const fn = sqlFunction(DELETE_DOCUMENT_TYPE)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })
})

describe('SQL: contar las referencias que RLS oculta', () => {
  it('cuenta todo el historial sin filtrar deleted_at', () => {
    const { src } = sqlFunction(REFERENCE_COUNTS)

    expect(src).toMatch(/from public\.vehicle_documents/)
    expect(src).toMatch(/group by vd\.document_type_id/)
    expect(src).not.toMatch(/deleted_at/)
  })

  it('expone sólo el agregado a quien administra el catálogo', () => {
    const fn = sqlFunction(REFERENCE_COUNTS)

    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
    expect(fn.src).toMatch(/assert_authenticated/)
    expect(fn.src).toMatch(/assert_not_blocked/)
    expect(fn.src).toMatch(/has_permission\('logistics\.catalog\.write'\)/)
  })
})
