import { describe, expect, it } from 'vitest'
import { fmtUsd } from './utils'

describe('fmtUsd', () => {
  it('por defecto no tiene decimales, como siempre', () => {
    expect(fmtUsd(23.5)).toBe('$24')
    expect(fmtUsd(1234.4)).toBe('$1,234')
    expect(fmtUsd(23.5, true)).toBe('24')
  })

  it('con decimals fija mínimo y máximo, con y sin símbolo', () => {
    expect(fmtUsd(23.5, false, 2)).toBe('$23.50')
    expect(fmtUsd(1234, false, 2)).toBe('$1,234.00')
    expect(fmtUsd(23.5, true, 2)).toBe('23.50')
    expect(fmtUsd(23.456, false, 1)).toBe('$23.5')
  })

  it('decimals 0 explícito es lo mismo que omitirlo', () => {
    expect(fmtUsd(23.5, false, 0)).toBe(fmtUsd(23.5))
    expect(fmtUsd(23.5, true, 0)).toBe(fmtUsd(23.5, true))
  })

  it('null/undefined siguen siendo —', () => {
    expect(fmtUsd(null, false, 2)).toBe('—')
    expect(fmtUsd(undefined)).toBe('—')
  })
})
