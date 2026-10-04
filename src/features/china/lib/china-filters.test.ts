import { describe, expect, it } from 'vitest'
import {
  CHINA_FILTER_PARAMS,
  CHINA_MANAGED_PARAMS,
  buildChinaFilterGroups,
  containsPattern,
  hasChinaFilters,
  parseChinaFilters,
} from './china-filters'
import { getChinaFilterOptions } from './china-filter-options'

const UUID = '0b1f3f0e-6a53-4d6c-9a05-3d3d3f6c8a11'

describe('parseChinaFilters', () => {
  it('sin params no hay filtros', () => {
    const f = parseChinaFilters({})
    expect(hasChinaFilters(f)).toBe(false)
    expect(f.fases).toEqual([])
  })

  it('lee cada filtro y recorta los textos', () => {
    const f = parseChinaFilters({
      q: '  byd  ',
      cliente: ' Ana ',
      modelo: 'Han 2025',
      vin: 'LSV',
      contenedor: 'msku',
      fase: UUID,
    })
    expect(f).toEqual({
      q: 'byd',
      cliente: 'Ana',
      modelo: 'Han 2025',
      vin: 'LSV',
      contenedor: 'msku',
      fases: [UUID],
    })
    expect(hasChinaFilters(f)).toBe(true)
  })

  it('una fase que no es un uuid no entra a la consulta', () => {
    expect(
      parseChinaFilters({ fase: `${UUID},no-es-uuid,'; drop` }).fases,
    ).toEqual([UUID])
  })

  it('un texto muy largo se acota', () => {
    expect(
      parseChinaFilters({ cliente: 'x'.repeat(500) }).cliente,
    ).toHaveLength(100)
  })

  it('un texto en blanco es ningún filtro', () => {
    expect(parseChinaFilters({ q: '   ' }).q).toBeNull()
  })
})

describe('containsPattern', () => {
  it('escapa los comodines que escribe el usuario', () => {
    expect(containsPattern('50%_x')).toBe('%50\\%\\_x%')
  })
})

describe('el panel', () => {
  it('declara los params que gobierna y «quitar filtros» los conoce todos (más la página)', () => {
    const groups = buildChinaFilterGroups(getChinaFilterOptions([]))
    const params = groups.flatMap((g) =>
      g.fields.flatMap((f) => ('param' in f ? [f.param] : [])),
    )
    for (const p of params) {
      expect(CHINA_MANAGED_PARAMS).toContain(p)
    }
    expect(CHINA_MANAGED_PARAMS).toContain('page')
    expect(CHINA_MANAGED_PARAMS).toContain(CHINA_FILTER_PARAMS.search)
  })

  it('filtra por fase, cliente, modelo y contenedor', () => {
    const groups = buildChinaFilterGroups(getChinaFilterOptions([]))
    const params = groups.flatMap((g) =>
      g.fields.flatMap((f) => ('param' in f ? [f.param] : [])),
    )
    expect(params).toEqual(
      expect.arrayContaining(['fase', 'cliente', 'modelo', 'contenedor']),
    )
  })

  it('las opciones de fase marcan las inactivas', () => {
    const options = getChinaFilterOptions([
      {
        id: 'a',
        name: 'Pagado',
        color: '#111',
        isInitial: true,
        isFinal: false,
        isActive: true,
        sortOrder: 1,
      },
      {
        id: 'b',
        name: 'Vieja',
        color: '#222',
        isInitial: false,
        isFinal: false,
        isActive: false,
        sortOrder: 2,
      },
    ])
    expect(options.states.map((o) => o.label)).toEqual([
      'Pagado',
      'Vieja (inactiva)',
    ])
  })
})
