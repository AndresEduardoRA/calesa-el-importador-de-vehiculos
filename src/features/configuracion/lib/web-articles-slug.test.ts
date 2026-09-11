import { describe, expect, it } from 'vitest'
import { slugifyTitle, validateSlugFormat } from './web-articles-slug'

describe('slugifyTitle', () => {
  it('convierte a minúsculas y separa palabras con guiones', () => {
    expect(slugifyTitle('Cómo importar un vehículo desde EE.UU.')).toBe(
      'como-importar-un-vehiculo-desde-ee-uu',
    )
  })

  it('saca acentos y signos de apertura', () => {
    expect(slugifyTitle('¿Cuánto cuesta nacionalizar?')).toBe(
      'cuanto-cuesta-nacionalizar',
    )
  })

  it('normaliza la eñe a n (sin diacrítico)', () => {
    expect(slugifyTitle('Año de fabricación y diseño')).toBe(
      'ano-de-fabricacion-y-diseno',
    )
  })

  it('no deja guiones al principio ni al final', () => {
    expect(slugifyTitle('  -- Título con espacios --  ')).toBe(
      'titulo-con-espacios',
    )
  })

  it('colapsa separadores repetidos en un solo guion', () => {
    expect(slugifyTitle('Uno   dos---tres')).toBe('uno-dos-tres')
  })
})

describe('validateSlugFormat', () => {
  it('rechaza el slug vacío', () => {
    const result = validateSlugFormat('')
    expect(result.ok).toBe(false)
  })

  it('rechaza mayúsculas', () => {
    const result = validateSlugFormat('Mi-Guia')
    expect(result.ok).toBe(false)
  })

  it('rechaza guion al inicio o al final', () => {
    expect(validateSlugFormat('-mi-guia').ok).toBe(false)
    expect(validateSlugFormat('mi-guia-').ok).toBe(false)
  })

  it('rechaza guiones dobles', () => {
    const result = validateSlugFormat('mi--guia')
    expect(result.ok).toBe(false)
  })

  it('rechaza el slug reservado por el build del sitio', () => {
    const result = validateSlugFormat('sin-guias-publicadas')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('reservado')
    }
  })

  it('acepta un slug bien formado', () => {
    expect(validateSlugFormat('como-importar-un-vehiculo').ok).toBe(true)
  })
})
