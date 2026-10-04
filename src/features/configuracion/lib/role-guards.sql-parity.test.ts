import { describe, expect, it } from 'vitest'

import { sqlFunction } from '../../../../test/sql-parity/catalog'
import { PROTECTED_PERMISSION_KEYS } from './role-guards'

/**
 * `PROTECTED_PERMISSION_KEYS` espeja el arreglo `v_protected_keys` del guardián
 * de claves protegidas (docs/flujos-por-origen.md §6.4, «El guardián, espejado»):
 * la pantalla deshabilita el interruptor de la última clave protegida en vez de
 * dejar que la base la rechace con `23514`. Si una migración suma o saca una
 * clave de ese arreglo y la constante no se entera, el interruptor deja de
 * anticipar lo que la base va a rechazar —o deshabilita uno que se puede apagar.
 * Lee el catálogo congelado: no necesita la base levantada.
 */

function protectedKeysIn(functionName: string): string[] {
  const { src } = sqlFunction(functionName)
  const match = /v_protected_keys\s+text\[\]\s*:=\s*array\[([^\]]*)\]/.exec(src)
  if (match?.[1] == null) {
    throw new Error(`${functionName}: no se encontró v_protected_keys`)
  }
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string)
}

describe('PROTECTED_PERMISSION_KEYS', () => {
  it.each(['rbac_guard_permission_admin_exists', 'rbac_set_role_permissions'])(
    'coincide con el arreglo de claves protegidas de %s',
    (name) => {
      expect([...protectedKeysIn(name)].sort()).toEqual(
        [...PROTECTED_PERMISSION_KEYS].sort(),
      )
    },
  )
})
