import { describe, expect, it } from 'vitest'
import {
  PHASE_PRESET_COLORS,
  checkPhaseColor,
  colorDistance,
  contrastRatio,
  hasPillContrast,
  isTooSimilar,
} from './flow-color'

describe('contrastRatio / hasPillContrast', () => {
  it('negro contra blanco da el máximo, 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
  })

  it('un gris medio contra sí mismo da 1:1', () => {
    expect(contrastRatio('#808080', '#808080')).toBeCloseTo(1, 5)
  })

  it('acepta un color oscuro saturado (texto blanco encima)', () => {
    expect(hasPillContrast('#1d4ed8')).toBe(true)
  })

  it('acepta un color claro (texto negro encima)', () => {
    expect(hasPillContrast('#fde68a')).toBe(true)
  })

  it('rechaza un gris medio: ni negro ni blanco llegan a 4.5:1', () => {
    expect(hasPillContrast('#808080')).toBe(false)
  })
})

describe('colorDistance / isTooSimilar', () => {
  it('un color contra sí mismo tiene distancia cero', () => {
    expect(colorDistance('#b91c1c', '#b91c1c')).toBe(0)
  })

  it('negro contra blanco es la distancia máxima, 100', () => {
    expect(colorDistance('#000000', '#ffffff')).toBeCloseTo(100, 0)
  })

  it('dos naranjas parecidos se marcan como muy similares', () => {
    expect(isTooSimilar('#c2410c', '#b45309')).toBe(true)
  })

  it('rojo y azul no se marcan como similares', () => {
    expect(isTooSimilar('#b91c1c', '#1d4ed8')).toBe(false)
  })
})

describe('PHASE_PRESET_COLORS: la paleta por defecto no arrastra el problema que evita', () => {
  it('los 10 colores pasan el contraste de píldora', () => {
    for (const hex of PHASE_PRESET_COLORS) {
      expect(hasPillContrast(hex)).toBe(true)
    }
  })

  it('ningún par de la paleta queda por debajo del umbral de "casi igual"', () => {
    const tooClose: string[] = []
    for (let i = 0; i < PHASE_PRESET_COLORS.length; i++) {
      for (let j = i + 1; j < PHASE_PRESET_COLORS.length; j++) {
        const a = PHASE_PRESET_COLORS[i]!
        const b = PHASE_PRESET_COLORS[j]!
        if (isTooSimilar(a, b)) {
          tooClose.push(`${a} / ${b}`)
        }
      }
    }
    expect(tooClose).toEqual([])
  })
})

describe('checkPhaseColor', () => {
  it('sin vecinos y con buen contraste, no hay problema', () => {
    expect(checkPhaseColor('#1d4ed8', [])).toBeNull()
  })

  it('denuncia el contraste antes que la similitud', () => {
    const issue = checkPhaseColor('#808080', [
      { name: 'Vecina', color: '#808080' },
    ])
    expect(issue?.kind).toBe('contrast')
  })

  it('denuncia similitud con la fase de al lado, nombrándola', () => {
    const issue = checkPhaseColor('#c2410c', [
      { name: 'Antes de subasta', color: '#b45309' },
    ])
    expect(issue).toEqual({
      kind: 'similar',
      message:
        'Muy parecido al color de «Antes de subasta», la fase de al lado: van a verse casi iguales en el tablero.',
    })
  })

  it('un vecino de color bien distinto no genera aviso', () => {
    expect(
      checkPhaseColor('#c2410c', [{ name: 'Otra', color: '#1d4ed8' }]),
    ).toBeNull()
  })
})
