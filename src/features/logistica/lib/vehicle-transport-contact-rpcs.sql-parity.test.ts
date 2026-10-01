import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'

const CONTACT_NAME = 'vehicle_transport_contact_name'
const CONTACT_OPTIONS = 'vehicle_transport_contact_options'

/**
 * El hueco que dejó A2 (docs/repuestos-y-flujos.md §3.4, A4 de §12):
 * `contact_categories`/`contact_companies` son RLS admin/owner, pero la
 * tarjeta «Transporte» la ve un asesor. Fija que las dos RPC de contacto
 * sigan pidiendo exactamente la clave que les toca — una regresión que las
 * dejara abiertas o cerradas de más no se notaría de otra forma.
 */
describe('SQL: vehicle_transport_contact_name — lectura, mismo gate que la policy de la tabla', () => {
  it('es SECURITY DEFINER con search_path fijo', () => {
    const fn = sqlFunction(CONTACT_NAME)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })

  it('pide auth antes de evaluar acceso, y el mismo OR que "vehicle_transport: leer"', () => {
    const { src } = sqlFunction(CONTACT_NAME)
    const authIdx = src.indexOf('assert_authenticated')
    const blockedIdx = src.indexOf('assert_not_blocked')
    const accessIdx = src.indexOf('can_access_vehicle_logistics')

    expect(authIdx).toBeGreaterThanOrEqual(0)
    expect(blockedIdx).toBeGreaterThan(authIdx)
    expect(accessIdx).toBeGreaterThan(blockedIdx)
    expect(src).toMatch(/has_permission\('logistics\.read\.all'\)/)
  })

  it('sin acceso devuelve vacío, no un error', () => {
    const { src } = sqlFunction(CONTACT_NAME)
    expect(src).toMatch(/if not \([\s\S]*?\) then\s+return;/)
    expect(src).not.toMatch(/raise exception/)
  })

  it('filtra vehículos en la papelera: SECURITY DEFINER bypasea la RESTRICTIVE de vehicle_transport', () => {
    const { src } = sqlFunction(CONTACT_NAME)
    expect(src).toMatch(/deleted_at is null/)
  })
})

describe('SQL: vehicle_transport_contact_options — sólo para editar, replica resolveContactOptionsByPurpose', () => {
  it('usa logistics.transport.write y rechaza con 42501', () => {
    const { src } = sqlFunction(CONTACT_OPTIONS)
    const permissionIdx = src.indexOf('has_permission')

    expect(src.indexOf('assert_authenticated')).toBeLessThan(permissionIdx)
    expect(src.indexOf('assert_not_blocked')).toBeLessThan(permissionIdx)
    expect(src).toMatch(/has_permission\('logistics\.transport\.write'\)/)
    expect(src).toMatch(/errcode = '42501'/)
  })

  it('es SECURITY DEFINER con search_path fijo', () => {
    const fn = sqlFunction(CONTACT_OPTIONS)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toContain('search_path=public')
  })

  it('acota siempre a empresas compartidas', () => {
    const { src } = sqlFunction(CONTACT_OPTIONS)
    const occurrences = src.match(/visibility = 'shared'/g) ?? []
    // Una vez por rama (sin categoría marcada / con categoría marcada): las
    // dos tienen que acotar a compartidas, ninguna puede devolver privadas.
    expect(occurrences.length).toBe(2)
  })

  it('cae a todas las compartidas cuando ninguna categoría ACTIVA tiene el propósito', () => {
    const { src } = sqlFunction(CONTACT_OPTIONS)
    expect(src).toMatch(/where cc\.is_active and cc\.purpose_key = p_purpose/)
    expect(src).toMatch(/'hasMarkedCategory', false/)
    expect(src).toMatch(/'hasMarkedCategory', true/)
  })
})
