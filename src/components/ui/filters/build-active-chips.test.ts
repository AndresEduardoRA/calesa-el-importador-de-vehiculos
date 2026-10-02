import { describe, expect, it } from 'vitest'
import {
  activeCountForGroup,
  allFilterParams,
  buildActiveChips,
} from './build-active-chips'
import type { FilterGroupDef } from './types'

const groups: FilterGroupDef[] = [
  {
    id: 'cliente',
    label: 'Cliente y VIN',
    fields: [
      { kind: 'text', label: 'Cliente', param: 'cliente' },
      { kind: 'text', label: 'VIN', param: 'vin', placeholder: 'VIN…' },
    ],
  },
]

const reader = (params: Record<string, string>) => (p: string) =>
  params[p] ?? null

describe('campo de texto', () => {
  it('un texto con valor es un chip «Etiqueta: valor» que se quita borrando su param', () => {
    const chips = buildActiveChips(groups, reader({ cliente: 'Alfa' }))
    expect(chips).toEqual([
      {
        key: 'cliente',
        label: 'Cliente: Alfa',
        clear: [{ param: 'cliente', value: null }],
      },
    ])
  })

  it('en blanco no cuenta', () => {
    expect(buildActiveChips(groups, reader({ cliente: '   ' }))).toEqual([])
    expect(buildActiveChips(groups, reader({}))).toEqual([])
  })

  it('suma al contador del grupo y a los params gobernados', () => {
    const get = reader({ cliente: 'Alfa', vin: 'ABC' })
    const [group] = groups
    expect(activeCountForGroup(group as FilterGroupDef, get)).toBe(2)
    expect(allFilterParams(groups)).toEqual(['cliente', 'vin'])
  })
})
