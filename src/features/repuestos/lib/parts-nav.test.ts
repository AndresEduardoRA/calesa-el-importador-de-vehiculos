import { describe, expect, it } from 'vitest'
import { Book } from 'lucide-react'
import { PARTS_NAV, isPartsNavActive, visiblePartsNav } from './parts-nav'

describe('PARTS_NAV', () => {
  it('tiene los grupos «Trabajo» y «Configuración», como logística', () => {
    expect(PARTS_NAV.map((g) => g.label)).toEqual(['Trabajo', 'Configuración'])
  })

  it('cada item apunta dentro de /repuestos, salvo los de configuración y el cotizador, que viven en otra ruta y llevan su clave', () => {
    for (const item of PARTS_NAV.flatMap((g) => g.items)) {
      if (
        item.href.startsWith('/configuracion/') ||
        item.href.startsWith('/cotizaciones-repuestos/')
      ) {
        expect(item.permission, item.href).toBeDefined()
      } else {
        expect(item.href).toMatch(/^\/repuestos(\/|$)/)
      }
    }
  })

  it('«Flujo de fases» lleva a la pestaña Repuestos y sólo lo ve quien tiene flows.parts.write', () => {
    const flujo = PARTS_NAV.flatMap((g) => g.items).find(
      (i) => i.label === 'Flujo de fases',
    )
    expect(flujo?.href).toBe('/configuracion/flujos?flujo=repuestos')
    expect(flujo?.permission).toBe('flows.parts.write')
    const labels = (permissions: string[]) =>
      visiblePartsNav(permissions).flatMap((g) => g.items.map((i) => i.label))
    expect(labels([])).not.toContain('Flujo de fases')
    expect(labels(['flows.parts.write'])).toContain('Flujo de fases')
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

describe('isPartsNavActive: el cotizador', () => {
  it('«Cotizar repuestos» se enciende en /nuevo y en una cotización, no en el resto', () => {
    const href = '/cotizaciones-repuestos/nuevo'
    expect(isPartsNavActive(href, '/cotizaciones-repuestos/nuevo')).toBe(true)
    expect(isPartsNavActive(href, '/cotizaciones-repuestos/abc')).toBe(true)
    expect(isPartsNavActive(href, '/repuestos')).toBe(false)
    expect(isPartsNavActive(href, '/cotizaciones-repuestos-x')).toBe(false)
  })
})

describe('visiblePartsNav', () => {
  it('con los permisos vacíos se ven todos los items que no llevan clave, y con todas las claves, todos', () => {
    const withoutKey = PARTS_NAV.map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.permission),
    })).filter((g) => g.items.length > 0)
    expect(visiblePartsNav([])).toEqual(withoutKey)
    expect(
      visiblePartsNav([
        'flows.parts.write',
        'parts.cost.read',
        'parts.quote.write',
        'parts.quote_config.write',
      ]),
    ).toEqual(PARTS_NAV)
  })

  it('«Cotizador» (B9) lleva a la configuración del cotizador y sólo lo ve quien tiene parts.quote_config.write', () => {
    const cotizador = PARTS_NAV.flatMap((g) => g.items).find(
      (i) => i.label === 'Cotizador',
    )
    expect(cotizador?.href).toBe('/configuracion/cotizacion')
    expect(cotizador?.permission).toBe('parts.quote_config.write')
    const labels = (permissions: string[]) =>
      visiblePartsNav(permissions).flatMap((g) => g.items.map((i) => i.label))
    expect(labels(['flows.parts.write'])).not.toContain('Cotizador')
    expect(labels(['parts.quote_config.write'])).toContain('Cotizador')
  })

  it('«Contenedores» y «Stock» (B8) los ve todo el que entra a la sección, sin clave propia', () => {
    const items = visiblePartsNav([]).flatMap((g) => g.items)
    expect(items.map((i) => i.href)).toEqual(
      expect.arrayContaining(['/repuestos/contenedores', '/repuestos/stock']),
    )
    for (const href of ['/repuestos/contenedores', '/repuestos/stock']) {
      expect(
        PARTS_NAV.flatMap((g) => g.items).find((i) => i.href === href),
      ).not.toHaveProperty('permission')
    }
  })

  it('«Cotizar repuestos» (B10) sólo lo ve quien tiene parts.quote.write', () => {
    const hrefs = (permissions: string[]) =>
      visiblePartsNav(permissions).flatMap((g) => g.items.map((i) => i.href))
    expect(hrefs([])).not.toContain('/cotizaciones-repuestos/nuevo')
    // Ni con la clave de configurar el cotizador ni con la de los costos.
    expect(
      hrefs([
        'parts.project.read',
        'parts.quote_config.write',
        'parts.cost.read',
      ]),
    ).not.toContain('/cotizaciones-repuestos/nuevo')
    expect(hrefs(['parts.quote.write'])).toContain(
      '/cotizaciones-repuestos/nuevo',
    )
  })

  it('«Compras» (B7) sólo la ve quien tiene parts.cost.read', () => {
    const hrefs = (permissions: string[]) =>
      visiblePartsNav(permissions).flatMap((g) => g.items.map((i) => i.href))
    expect(hrefs([])).not.toContain('/repuestos/compras')
    // Ni siquiera con todo lo demás: ver repuestos no es ver costos.
    expect(hrefs(['parts.project.read', 'flows.parts.write'])).not.toContain(
      '/repuestos/compras',
    )
    expect(hrefs(['parts.cost.read'])).toContain('/repuestos/compras')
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
