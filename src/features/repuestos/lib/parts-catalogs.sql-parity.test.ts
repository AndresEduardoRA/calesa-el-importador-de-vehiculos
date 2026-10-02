import { describe, expect, it } from 'vitest'

import { sqlFunction, sqlPolicy } from '../../../../test/sql-parity/catalog'
import { PARTS_CATALOGS } from './parts-catalogs'

/**
 * B1 de `docs/repuestos-y-flujos.md` (§6.6, §6.7): los cinco catálogos propios
 * de repuestos. Fija tres cosas contra el catálogo congelado de la base:
 *
 * 1. La lista cerrada de la base (`_parts_catalog_meta`) y `PARTS_CATALOGS`
 *    describen los mismos catálogos — clave, tabla y título. Si se agrega uno
 *    de un lado sin el otro, la pantalla ofrecería un catálogo que las RPC
 *    rechazan (o al revés).
 * 2. Cada RPC pública pide `parts.catalog.write` después de los candados de
 *    sesión, es SECURITY DEFINER con `search_path` fijo, y no deja que
 *    `p_catalog` llegue al SQL dinámico sin pasar por la lista cerrada.
 * 3. Las políticas: leer con `parts.project.read`, escribir con
 *    `parts.catalog.write`. Ninguna al revés.
 */

const PUBLIC_RPC = [
  'create_parts_catalog_entry',
  'update_parts_catalog_entry',
  'set_parts_catalog_entry_active',
  'swap_parts_catalog_sort_order',
  'get_parts_catalog_reference_counts',
  'delete_parts_catalog_entry',
] as const

describe('SQL: la lista cerrada de catálogos coincide con PARTS_CATALOGS', () => {
  // Las filas del VALUES de `_parts_catalog_meta`: ('key', 'tabla', 'Título').
  const rows = [
    ...sqlFunction('_parts_catalog_meta').src.matchAll(
      /\(\s*'([a-z_]+)'\s*,\s*'([a-z_]+)'\s*,\s*'([^']+)'\s*\)/g,
    ),
  ].map((m) => ({ key: m[1], table: m[2], title: m[3] }))

  it('tiene exactamente los mismos catálogos, con la misma tabla y el mismo título', () => {
    expect(rows).toEqual(
      PARTS_CATALOGS.map((c) => ({
        key: c.key,
        table: c.table,
        title: c.title,
      })),
    )
  })

  it('es interna: no es SECURITY DEFINER', () => {
    expect(sqlFunction('_parts_catalog_meta').securityDefiner).toBe(false)
  })
})

describe.each(PUBLIC_RPC)('SQL: %s', (name) => {
  const fn = sqlFunction(name)

  it('pide los candados de sesión y después parts.catalog.write', () => {
    const permission = fn.src.indexOf('has_permission')
    expect(fn.src.indexOf('assert_authenticated')).toBeGreaterThanOrEqual(0)
    expect(fn.src.indexOf('assert_authenticated')).toBeLessThan(permission)
    expect(fn.src.indexOf('assert_not_blocked')).toBeLessThan(permission)
    expect(fn.src).toMatch(/has_permission\('parts\.catalog\.write'\)/)
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })

  it('resuelve el catálogo por la lista cerrada antes de armar SQL dinámico', () => {
    const meta = fn.src.indexOf('_parts_catalog_meta')
    expect(meta).toBeGreaterThanOrEqual(0)
    const firstExecute = fn.src.indexOf('execute')
    if (firstExecute >= 0) {
      expect(meta).toBeLessThan(firstExecute)
    }
    // El identificador sale de la lista (`%I` de v_meta.tbl), nunca del
    // parámetro del cliente.
    expect(fn.src).not.toMatch(/format\([^)]*p_catalog/)
  })
})

describe('SQL: borrar un valor se frena solo cuando algo lo referencia', () => {
  const { src } = sqlFunction('delete_parts_catalog_entry')

  it('bloquea la fila, cuenta las referencias y recién después audita y borra', () => {
    const lock = src.indexOf('for update')
    const count = src.indexOf('_parts_catalog_reference_sql')
    const audit = src.indexOf('insert into public.audit_logs')
    const del = src.indexOf('delete from public.%I')
    expect(lock).toBeGreaterThanOrEqual(0)
    expect(lock).toBeLessThan(count)
    expect(count).toBeLessThan(audit)
    expect(audit).toBeLessThan(del)
    expect(src).toMatch(/'parts_catalog_deleted'/)
  })

  it('las referencias salen de pg_constraint y no excluyen filas con borrado suave', () => {
    const ref = sqlFunction('_parts_catalog_reference_sql').src
    expect(ref).toMatch(/pg_constraint/)
    expect(ref).toMatch(/contype = 'f'/)
    expect(ref).not.toMatch(/deleted_at/)
  })
})

describe.each(PARTS_CATALOGS)('RLS: $table', ({ table }) => {
  it('lee con parts.project.read', () => {
    const p = sqlPolicy(`${table}: leer`)
    expect(p.command).toBe('SELECT')
    expect(p.roles).toEqual(['authenticated'])
    expect(p.using).toMatch(/has_permission\('parts\.project\.read'/)
    expect(p.using).not.toMatch(/parts\.catalog\.write/)
  })

  it.each([
    ['insertar', 'INSERT'],
    ['editar', 'UPDATE'],
    ['eliminar', 'DELETE'],
  ])(
    'escribe (%s) con parts.catalog.write y no con otra clave',
    (verb, cmd) => {
      const p = sqlPolicy(`${table}: ${verb}`)
      expect(p.command).toBe(cmd)
      expect(p.roles).toEqual(['authenticated'])
      const text = `${p.using ?? ''} ${p.withCheck ?? ''}`
      expect(text).toMatch(/has_permission\('parts\.catalog\.write'/)
      expect(text).not.toMatch(/parts\.project\.read/)
    },
  )
})
