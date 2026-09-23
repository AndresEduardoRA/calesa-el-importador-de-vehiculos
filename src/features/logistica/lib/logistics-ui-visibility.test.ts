import { describe, expect, it } from 'vitest'
import { buildLogisticsFilterGroups } from './logistics-filters'
import { LOGISTICS_NAV } from './logistics-nav'

const HIDDEN_ROUTES = [
  '/logistica/embarques',
  '/logistica/declaraciones',
] as const

describe('visibilidad de agrupaciones logísticas', () => {
  it('no publica embarques ni declaraciones en la navegación', () => {
    const hrefs = LOGISTICS_NAV.flatMap((group) =>
      group.items.map((item) => item.href),
    )

    for (const route of HIDDEN_ROUTES) {
      expect(hrefs).not.toContain(route)
    }
  })

  it('no ofrece filtros de embarque, declaración ni aforo', () => {
    const groups = buildLogisticsFilterGroups({ phases: [] })

    expect(groups.map((group) => group.id)).toEqual([
      'fase',
      'antiguedad',
      'documentos',
    ])
    expect(JSON.stringify(groups)).not.toMatch(
      /embarque|declaracion|declaración|aforo/i,
    )
  })
})
