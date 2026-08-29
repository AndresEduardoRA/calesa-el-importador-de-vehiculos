import { describe, expect, it } from 'vitest'
import { parseQuoteFilters } from '@/features/cotizaciones/lib/quotes-filters'

describe('parseQuoteFilters — showAllQuotes (agrupación por vehículo)', () => {
  it('sin el param en la URL: false (agrupado, es el default)', () => {
    expect(parseQuoteFilters({}).showAllQuotes).toBe(false)
  })

  it('todas=si: true (sin agrupar)', () => {
    expect(parseQuoteFilters({ todas: 'si' }).showAllQuotes).toBe(true)
  })

  it('cualquier otro valor cae a false', () => {
    expect(parseQuoteFilters({ todas: 'no' }).showAllQuotes).toBe(false)
    expect(parseQuoteFilters({ todas: '1' }).showAllQuotes).toBe(false)
    expect(parseQuoteFilters({ todas: '' }).showAllQuotes).toBe(false)
  })
})
