import { describe, expect, it } from 'vitest'

import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_MISMATCH_MESSAGE,
  WEAK_PASSWORD_MESSAGE,
  passwordProblems,
  validateNewPassword,
} from './password-rules'

describe('passwordProblems', () => {
  it('acepta 8 o más caracteres con letras y dígitos', () => {
    expect(passwordProblems('Clave12345')).toEqual([])
    expect(passwordProblems('password123')).toEqual([])
    expect(passwordProblems('contraseña1')).toEqual([])
  })

  it(`pide ${MIN_PASSWORD_LENGTH} caracteres como mínimo`, () => {
    expect(passwordProblems('abc123')).toEqual(['too_short'])
    expect(passwordProblems('abcdef1').includes('too_short')).toBe(true)
    expect(passwordProblems('abcdefg1').includes('too_short')).toBe(false)
  })

  it('pide al menos una letra y al menos un dígito', () => {
    expect(passwordProblems('12345678')).toEqual(['needs_letter'])
    expect(passwordProblems('abcdefgh')).toEqual(['needs_digit'])
    expect(passwordProblems('')).toEqual([
      'too_short',
      'needs_letter',
      'needs_digit',
    ])
  })

  it('un símbolo no reemplaza a una letra ni a un dígito', () => {
    expect(passwordProblems('!!!!!!!!')).toEqual([
      'needs_letter',
      'needs_digit',
    ])
  })
})

describe('validateNewPassword', () => {
  it('devuelve null con una contraseña válida repetida igual', () => {
    expect(validateNewPassword('Clave12345', 'Clave12345')).toBeNull()
  })

  it('rechaza la débil antes de comparar con la repetición', () => {
    expect(validateNewPassword('abc', 'abc')).toBe(WEAK_PASSWORD_MESSAGE)
    expect(validateNewPassword('abc', 'otra')).toBe(WEAK_PASSWORD_MESSAGE)
  })

  it('rechaza una repetición distinta', () => {
    expect(validateNewPassword('Clave12345', 'Clave12346')).toBe(
      PASSWORD_MISMATCH_MESSAGE,
    )
  })
})
