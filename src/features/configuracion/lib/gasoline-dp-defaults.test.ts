import { describe, expect, it } from 'vitest'
import { gasolineDpDefaultsFromRows } from './gasoline-dp-defaults'

describe('gasolineDpDefaultsFromRows', () => {
  it('expone sólo el factor vigente de USA y China', () => {
    expect(
      gasolineDpDefaultsFromRows([
        {
          import_source: 'usa',
          params: {
            quote_gasoline_dp_factor: 0.8,
            quote_flete: 900,
            quote_iva_percent: 0.1494,
          },
        },
        {
          import_source: 'china',
          params: {
            quote_gasoline_dp_factor: 0.75,
            quote_china_export_docs: 200,
          },
        },
        { import_source: 'office', params: {} },
      ]),
    ).toEqual({ usa: 0.8, china: 0.75 })
  })

  it('no inventa valores si falta la publicada o el factor es inválido', () => {
    expect(
      gasolineDpDefaultsFromRows([
        {
          import_source: 'usa',
          params: { quote_gasoline_dp_factor: '0.8' },
        },
        {
          import_source: 'china',
          params: { quote_gasoline_dp_factor: Number.NaN },
        },
      ]),
    ).toEqual({ usa: null, china: null })
  })
})
