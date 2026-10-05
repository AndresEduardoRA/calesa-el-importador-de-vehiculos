import { describe, expect, it } from 'vitest'

import { refHref } from './notification-href'

describe('refHref', () => {
  it('el aviso de demora de una unidad China abre su ficha', () => {
    expect(refHref({ ref_table: 'china_units', ref_id: 'u-1' })).toBe(
      '/china/unidades/u-1',
    )
  })

  it('lo que ya tenía destino sigue igual', () => {
    expect(refHref({ ref_table: 'vehicles', ref_id: 'v-1' })).toBe(
      '/vehiculos/usa/v-1',
    )
    expect(refHref({ ref_table: 'leads', ref_id: 'l-1' })).toBe('/leads/l-1')
    expect(refHref({ ref_table: 'events', ref_id: 'e-1' })).toBe('/agenda')
    expect(refHref({ ref_table: 'customs_declarations', ref_id: 'd-1' })).toBe(
      '/logistica/declaraciones/d-1',
    )
  })

  it('sin tabla, sin id o con una tabla sin pantalla: null', () => {
    expect(refHref({ ref_table: null, ref_id: null })).toBeNull()
    expect(refHref({ ref_table: 'china_units', ref_id: null })).toBeNull()
    expect(refHref({ ref_table: 'otra', ref_id: 'x' })).toBeNull()
  })
})
