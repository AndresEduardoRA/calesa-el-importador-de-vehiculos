import { describe, expect, it } from 'vitest'

import {
  lastHolderKeys,
  permissionDisabledReason,
  PROTECTED_PERMISSION_KEYS,
} from './role-guards'

const NAMES = {
  'logistics.state_config.write': 'Configurar el flujo de vehículos',
  'flows.parts.write': 'Configurar el flujo de repuestos',
}

const owner = {
  id: 'owner',
  permissionKeys: ['rbac.role.read', 'flows.parts.write', 'other.key'],
}
const admin = {
  id: 'admin',
  permissionKeys: ['logistics.state_config.write', 'flows.parts.write'],
}
const advisor = { id: 'advisor', permissionKeys: [] as string[] }

describe('lastHolderKeys', () => {
  it('es el último portador de la clave protegida que ningún otro rol tiene', () => {
    const map = lastHolderKeys({
      role: admin,
      roles: [owner, admin, advisor],
      permissionNames: NAMES,
    })
    expect([...map]).toEqual([
      ['logistics.state_config.write', 'Configurar el flujo de vehículos'],
    ])
  })

  it('si otro rol también la tiene, no es el último', () => {
    const map = lastHolderKeys({
      role: owner,
      roles: [owner, admin, advisor],
      permissionNames: NAMES,
    })
    expect(map.size).toBe(0)
  })

  it('una clave que no está protegida no cuenta, aunque la tenga un solo rol', () => {
    expect(PROTECTED_PERMISSION_KEYS).not.toContain('other.key')
    const map = lastHolderKeys({
      role: owner,
      roles: [owner, admin],
      permissionNames: NAMES,
    })
    expect(map.has('other.key')).toBe(false)
  })

  it('cae a la clave si el catálogo no trae el nombre', () => {
    const map = lastHolderKeys({
      role: admin,
      roles: [admin],
      permissionNames: {},
    })
    expect(map.get('flows.parts.write')).toBe('flows.parts.write')
  })
})

describe('permissionDisabledReason · el guardián', () => {
  const mine = new Set(['logistics.state_config.write', 'flows.parts.write'])

  it('deshabilita la clave de la que el rol es el último portador, y dice por qué', () => {
    const lastHolderOf = lastHolderKeys({
      role: admin,
      roles: [owner, admin],
      permissionNames: NAMES,
    })
    const reason = permissionDisabledReason({
      permissionKey: 'logistics.state_config.write',
      role: {
        key: 'admin',
        name: 'Admin',
        isSystem: true,
        isDominated: true,
        userCount: 1,
      },
      canWrite: true,
      myPermissionKeys: mine,
      lastHolderOf,
    })
    expect(reason).toContain(
      'Es el último rol con «Configurar el flujo de vehículos»',
    )
    expect(reason).toContain('nadie podría volver a otorgarla')
  })

  it('no toca las demás claves del mismo rol', () => {
    const lastHolderOf = lastHolderKeys({
      role: admin,
      roles: [owner, admin],
      permissionNames: NAMES,
    })
    expect(
      permissionDisabledReason({
        permissionKey: 'flows.parts.write',
        role: {
          key: 'admin',
          name: 'Admin',
          isSystem: true,
          isDominated: true,
          userCount: 1,
        },
        canWrite: true,
        myPermissionKeys: mine,
        lastHolderOf,
      }),
    ).toBeNull()
  })

  it('sin `lastHolderOf` (alta de un rol nuevo) no anticipa nada', () => {
    expect(
      permissionDisabledReason({
        permissionKey: 'flows.parts.write',
        role: null,
        canWrite: true,
        myPermissionKeys: mine,
      }),
    ).toBeNull()
  })
})
