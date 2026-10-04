import { describe, expect, it } from 'vitest'
import { CHINA_NAV, isChinaNavActive, visibleChinaNav } from './china-nav'

describe('CHINA_NAV', () => {
  it('tiene los grupos «Trabajo» y «Configuración», como repuestos', () => {
    expect(CHINA_NAV.map((g) => g.label)).toEqual(['Trabajo', 'Configuración'])
  })

  it('«Unidades» lo ve todo el que entra a la sección', () => {
    const labels = visibleChinaNav([]).flatMap((g) =>
      g.items.map((i) => i.label),
    )
    expect(labels).toEqual(['Unidades'])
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
