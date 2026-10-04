import { describe, expect, it } from 'vitest'
import { CHINA_NAV, isChinaNavActive, visibleChinaNav } from './china-nav'

describe('CHINA_NAV', () => {
  it('tiene los grupos «Trabajo» y «Configuración», como repuestos', () => {
    expect(CHINA_NAV.map((g) => g.label)).toEqual(['Trabajo', 'Configuración'])
  })

  it('«Unidades» y «Contenedores» los ve todo el que entra a la sección', () => {
    const labels = visibleChinaNav([]).flatMap((g) =>
      g.items.map((i) => i.label),
    )
    expect(labels).toEqual(['Unidades', 'Contenedores'])
  })

  it('«Tipos de documento» (C5) lleva al catálogo propio de China y sólo lo ve quien tiene china.catalog.write', () => {
    const tipos = CHINA_NAV.flatMap((g) => g.items).find(
      (i) => i.label === 'Tipos de documento',
    )
    expect(tipos?.href).toBe('/china/tipos-de-documento')
    expect(tipos?.permission).toBe('china.catalog.write')
    const labels = (permissions: string[]) =>
      visibleChinaNav(permissions).flatMap((g) => g.items.map((i) => i.label))
    expect(labels([])).not.toContain('Tipos de documento')
    expect(labels(['china.catalog.write'])).toContain('Tipos de documento')
    // Y se enciende en su propia ruta.
    expect(
      isChinaNavActive(
        '/china/tipos-de-documento',
        '/china/tipos-de-documento',
      ),
    ).toBe(true)
    expect(isChinaNavActive('/china', '/china/tipos-de-documento')).toBe(false)
  })

  it('«Flujo de fases» lleva a la pestaña China y sólo lo ve quien tiene flows.china.write', () => {
    const flujo = CHINA_NAV.flatMap((g) => g.items).find(
      (i) => i.label === 'Flujo de fases',
    )
    expect(flujo?.href).toBe('/configuracion/flujos?flujo=china')
    expect(flujo?.permission).toBe('flows.china.write')
    const labels = (permissions: string[]) =>
      visibleChinaNav(permissions).flatMap((g) => g.items.map((i) => i.label))
    expect(labels([])).not.toContain('Flujo de fases')
    expect(labels(['flows.china.write'])).toContain('Flujo de fases')
  })
})

describe('isChinaNavActive', () => {
  it('«Contenedores» se enciende en su ruta, y «Unidades» no', () => {
    expect(isChinaNavActive('/china/contenedores', '/china/contenedores')).toBe(
      true,
    )
    expect(isChinaNavActive('/china/contenedores', '/china')).toBe(false)
    expect(isChinaNavActive('/china/contenedores', '/china/unidades/abc')).toBe(
      false,
    )
  })

  it('«Unidades» se enciende en la hoja y en la ficha, no en otra sub-ruta', () => {
    expect(isChinaNavActive('/china', '/china')).toBe(true)
    expect(isChinaNavActive('/china', '/china/unidades/abc')).toBe(true)
    expect(isChinaNavActive('/china', '/china/contenedores')).toBe(false)
  })

  it('un enlace con query (Configuración) no se enciende nunca', () => {
    expect(
      isChinaNavActive(
        '/configuracion/flujos?flujo=china',
        '/configuracion/flujos',
      ),
    ).toBe(false)
  })
})
