import { describe, expect, it } from 'vitest'
import { normalizeHexColor } from './palette-defaults'

describe('normalizeHexColor', () => {
  it('expande 3 dígitos a 6', () => {
    expect(normalizeHexColor('#abc')).toBe('#aabbcc')
  })

  it('deja 6 dígitos como están, en minúscula', () => {
    expect(normalizeHexColor('#AABBCC')).toBe('#aabbcc')
  })

  it('recorta espacios', () => {
    expect(normalizeHexColor('  #fff  ')).toBe('#ffffff')
  })

  it('cae a #000000 si no matchea 3 ni 6 dígitos', () => {
    expect(normalizeHexColor('rojo')).toBe('#000000')
    expect(normalizeHexColor('#12345')).toBe('#000000')
    expect(normalizeHexColor('')).toBe('#000000')
  })
})
