import { describe, expect, it } from 'vitest'
import { Book } from 'lucide-react'
import { PARTS_NAV, isPartsNavActive, visiblePartsNav } from './parts-nav'

describe('PARTS_NAV', () => {
  it('tiene los grupos «Trabajo» y «Configuración», como logística', () => {
    expect(PARTS_NAV.map((g) => g.label)).toEqual(['Trabajo', 'Configuración'])
  })

  it('cada item apunta dentro de /repuestos', () => {
    for (const item of PARTS_NAV.flatMap((g) => g.items)) {
      expect(item.href).toMatch(/^\/repuestos(\/|$)/)
    }
  })
})

describe('isPartsNavActive', () => {
  it('«Pedidos» no se enciende en una sub-ruta', () => {
    expect(isPartsNavActive('/repuestos', '/repuestos')).toBe(true)
    expect(isPartsNavActive('/repuestos', '/repuestos/catalogos')).toBe(false)
  })

  it('«Catálogos» se enciende en la ruta y debajo de ella, no en una hermana', () => {
    expect(
      isPartsNavActive('/repuestos/catalogos', '/repuestos/catalogos'),
    ).toBe(true)
    expect(
      isPartsNavActive('/repuestos/catalogos', '/repuestos/catalogos/x'),
    ).toBe(true)
    expect(isPartsNavActive('/repuestos/catalogos', '/repuestos/stock')).toBe(
      false,
    )
    expect(
      isPartsNavActive('/repuestos/catalogos', '/repuestos/catalogos-viejos'),
    ).toBe(false)
  })
})

describe('visiblePartsNav', () => {
  it('sin items con clave, todos los grupos se ven con cualquier permiso', () => {
    expect(visiblePartsNav([])).toEqual(PARTS_NAV)
  })

  it('filtra por clave y descarta el grupo que queda vacío', () => {
    const groups = [
      {
        label: 'Trabajo',
        items: [{ href: '/repuestos', label: 'Pedidos', icon: Book }],
      },
      {
        label: 'Edición',
        items: [
          {
            href: '/repuestos/catalogos',
            label: 'Catálogos',
            icon: Book,
            permission: 'parts.catalog.write' as const,
          },
        ],
      },
    ]
    expect(visiblePartsNav([], groups).map((g) => g.label)).toEqual(['Trabajo'])
    expect(
      visiblePartsNav(['parts.catalog.write'], groups).map((g) => g.label),
    ).toEqual(['Trabajo', 'Edición'])
  })
})
