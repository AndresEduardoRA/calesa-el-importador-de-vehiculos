import { describe, expect, it } from 'vitest'
import { VEHICLE_TYPE_OPTIONS } from '@/features/cotizaciones/lib/vehicle-type'
import {
  buildDealerFilterGroups,
  CATALOG_FILTER_PARAMS,
} from '@/features/catalogo/lib/catalog-filters'
import { asDealerType } from '@/features/catalogo/types'

describe('el filtro de tipo de la lista dealer', () => {
  it('asDealerType deja pasar los cuatro tipos y descarta cualquier otra cosa (un ?tipo= escrito a mano no llega a la RPC)', () => {
    for (const { key } of VEHICLE_TYPE_OPTIONS) {
      expect(asDealerType(key)).toBe(key)
    }
    expect(asDealerType(undefined)).toBeNull()
    expect(asDealerType('')).toBeNull()
    expect(asDealerType('camion')).toBeNull()
    expect(asDealerType('MOTO')).toBeNull()
    expect(asDealerType('moto,auto')).toBeNull()
  })

  it('el panel de la pestaña ofrece «Tipo» (selección única, `tipo`) con los mismos cuatro tipos y en el mismo orden que el cotizador', () => {
    const groups = buildDealerFilterGroups(null, null)
    // Sin facetas: estado, tipo y los filtros de ficha que no dependen de ellas (dealer-list-filters.test.ts).
    expect(groups.map((g) => g.id).slice(0, 2)).toEqual(['estado', 'tipo'])
    const tipo = groups.find((g) => g.id === 'tipo')!
    expect(tipo.fields).toHaveLength(1)
    const field = tipo.fields[0]!
    expect(field).toMatchObject({ kind: 'single', param: 'tipo' })
    expect(CATALOG_FILTER_PARAMS.type).toBe('tipo')
    if (field.kind !== 'single') {
      throw new Error('el filtro de tipo es de selección única')
    }
    expect(field.options).toEqual(
      VEHICLE_TYPE_OPTIONS.map((o) => ({ value: o.key, label: o.label })),
    )
  })
})
