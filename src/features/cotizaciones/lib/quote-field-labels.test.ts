import { describe, expect, it } from 'vitest'
import { quoteFieldLabel } from '@/features/cotizaciones/lib/quote-field-labels'

describe('quoteFieldLabel', () => {
  it('una compra dealer no habla de subasta', () => {
    expect(quoteFieldLabel('auction', 'dealer')).toBe('Precio del dealer')
    expect(quoteFieldLabel('fob_or_msrp', 'dealer')).toBe('Valor tabla')
    expect(quoteFieldLabel('computed_fees', 'dealer')).toBe(
      'Fee / tax del dealer',
    )
  })

  it('los otros orígenes (y sin origen) conservan sus rótulos', () => {
    expect(quoteFieldLabel('auction')).toBe('Subasta')
    expect(quoteFieldLabel('auction', 'usa')).toBe('Subasta')
    expect(quoteFieldLabel('fob_or_msrp', 'china')).toBe('FOB / compra')
  })

  it('lo que no cambia de nombre vale igual en una compra dealer', () => {
    expect(quoteFieldLabel('crane', 'dealer')).toBe('Grúa')
    expect(quoteFieldLabel('dealer_container', 'dealer')).toBe(
      'Contenedor (pies)',
    )
  })

  it('el destino del transporte de la pareja tiene su rótulo (Revisiones)', () => {
    expect(quoteFieldLabel('dealer_destination', 'dealer')).toBe(
      'Destino del transporte',
    )
  })

  it('una columna sin rótulo se muestra con su nombre crudo', () => {
    expect(quoteFieldLabel('columna_nueva', 'dealer')).toBe('columna_nueva')
  })
})
