import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildRateCardPng,
  computeGapPercent,
  computeLayout,
  computeLayoutUnified,
  computeLogoDrawWidth,
  formatGapLabel,
  formatGapPercent,
  formatRateBs,
  formatRateCardDate,
  formatRateCardDateTime,
  resolveDimensions,
  resolvePalette,
  sanitizeRate,
} from '@/features/configuracion/lib/rate-card-image'

describe('sanitizeRate', () => {
  it('devuelve el mismo valor cuando es finito', () => {
    expect(sanitizeRate(6.96)).toBe(6.96)
    expect(sanitizeRate(0)).toBe(0)
  })

  it('NaN o infinito se tratan como 0', () => {
    expect(sanitizeRate(NaN)).toBe(0)
    expect(sanitizeRate(Infinity)).toBe(0)
    expect(sanitizeRate(-Infinity)).toBe(0)
  })
})

describe('resolveDimensions', () => {
  it('square es 1080x1080 con airFactor 1', () => {
    expect(resolveDimensions('square')).toEqual({
      width: 1080,
      height: 1080,
      padding: 92,
      airFactor: 1,
    })
  })

  it('story es 1080x1350 con más aire (airFactor > 1)', () => {
    const dims = resolveDimensions('story')
    expect(dims.width).toBe(1080)
    expect(dims.height).toBe(1350)
    expect(dims.airFactor).toBeGreaterThan(1)
  })
})

describe('resolvePalette', () => {
  it('light y dark usan el mismo azul de marca', () => {
    expect(resolvePalette('light').blue).toBe('#14537d')
    expect(resolvePalette('dark').blue).toBe('#14537d')
  })

  it('el rojo cambia entre light y dark', () => {
    expect(resolvePalette('light').red).toBe('#c1272d')
    expect(resolvePalette('dark').red).toBe('#f4696f')
  })
})

describe('computeGapPercent', () => {
  it('calcula la brecha como (paralelo - oficial) / oficial * 100', () => {
    expect(computeGapPercent(10, 11)).toBeCloseTo(10, 5)
    expect(computeGapPercent(10, 10)).toBeCloseTo(0, 5)
  })

  it('devuelve null cuando oficial es 0 (evita NaN/Infinity)', () => {
    expect(computeGapPercent(0, 10)).toBeNull()
  })

  it('trata valores no numéricos como 0', () => {
    expect(computeGapPercent(NaN, 10)).toBeNull()
  })
})

describe('formatRateBs', () => {
  it('formatea con 2 decimales y coma es-BO', () => {
    expect(formatRateBs(6.96)).toBe('6,96')
    expect(formatRateBs(7)).toBe('7,00')
  })

  it('valores no numéricos se formatean como 0,00', () => {
    expect(formatRateBs(NaN)).toBe('0,00')
  })
})

describe('formatGapPercent / formatGapLabel', () => {
  it('formatea con 1 decimal y coma', () => {
    expect(formatGapPercent(10, 11)).toBe('10,0%')
  })

  it('muestra — cuando oficial es 0, nunca NaN/Infinity', () => {
    expect(formatGapPercent(0, 11)).toBe('—')
    expect(formatGapLabel(0, 11)).toBe('Brecha —')
  })

  it('formatGapLabel antepone "Brecha "', () => {
    expect(formatGapLabel(10, 11)).toBe('Brecha 10,0%')
  })
})

describe('formatRateCardDate', () => {
  it('formatea "7 sep 2026" (sin cero a la izquierda, mes abreviado español)', () => {
    expect(formatRateCardDate(new Date(2026, 8, 7))).toBe('7 sep 2026')
  })
})

describe('formatRateCardDateTime', () => {
  it('agrega la hora en formato 12h junto a la fecha', () => {
    expect(formatRateCardDateTime(new Date(2026, 8, 7, 14, 30))).toBe(
      '7 sep 2026 · 02:30 PM',
    )
  })

  it('rellena con cero la hora antes del mediodía', () => {
    expect(formatRateCardDateTime(new Date(2026, 8, 7, 9, 5))).toBe(
      '7 sep 2026 · 09:05 AM',
    )
  })
})

describe('computeLogoDrawWidth', () => {
  it('mantiene la proporción con alto fijo 84px', () => {
    const width = computeLogoDrawWidth(5430, 1473)
    expect(width).toBe(Math.round(84 * (5430 / 1473)))
  })

  it('nunca supera el ancho máximo', () => {
    const width = computeLogoDrawWidth(10000, 100, 84, 480)
    expect(width).toBeLessThanOrEqual(480)
  })

  it('con dimensiones inválidas devuelve un fallback defensivo, sin lanzar', () => {
    expect(computeLogoDrawWidth(NaN, NaN)).toBe(240)
    expect(computeLogoDrawWidth(100, 0)).toBe(240)
  })
})

describe('computeLayout', () => {
  it('las secciones aparecen en orden creciente (square)', () => {
    const layout = computeLayout(resolveDimensions('square'))
    expect(layout.headerBottom).toBeGreaterThan(layout.headerTop)
    expect(layout.titleBaseline).toBeGreaterThan(layout.headerBottom)
    expect(layout.subtitleBaseline).toBeGreaterThan(layout.titleBaseline)
    expect(layout.oficialLabelBaseline).toBeGreaterThan(layout.subtitleBottom)
    expect(layout.oficialValueBaseline).toBeGreaterThan(
      layout.oficialLabelBaseline,
    )
    expect(layout.separator1Y).toBeGreaterThan(layout.oficialValueBottom)
    expect(layout.paraleloLabelBaseline).toBeGreaterThan(layout.separator1Y)
    expect(layout.paraleloValueBaseline).toBeGreaterThan(
      layout.paraleloLabelBaseline,
    )
    expect(layout.pillTop).toBeGreaterThan(layout.paraleloValueBottom)
    expect(layout.pillBottom).toBeGreaterThan(layout.pillTop)
    expect(layout.footerSeparatorY).toBeGreaterThan(layout.pillBottom)
    expect(layout.disclaimerBaseline).toBeGreaterThan(layout.footerSeparatorY)
  })

  it('story tiene más aire que square en cada gap entre secciones', () => {
    const square = computeLayout(resolveDimensions('square'))
    const story = computeLayout(resolveDimensions('story'))
    // Cada "baseline - bottom anterior" es gap*airFactor + un offset de fuente
    // constante (no escala) — por eso la comparación es "más aire", no una
    // proporción exacta al airFactor.
    expect(story.titleBaseline - story.headerBottom).toBeGreaterThan(
      square.titleBaseline - square.headerBottom,
    )
    expect(story.subtitleBaseline - story.titleBottom).toBeGreaterThan(
      square.subtitleBaseline - square.titleBottom,
    )
    expect(story.oficialLabelBaseline - story.subtitleBottom).toBeGreaterThan(
      square.oficialLabelBaseline - square.subtitleBottom,
    )
    expect(story.pillTop - story.paraleloValueBottom).toBeGreaterThan(
      square.pillTop - square.paraleloValueBottom,
    )
  })

  it('nunca se pasa del padding inferior (square y story)', () => {
    for (const format of ['square', 'story'] as const) {
      const dims = resolveDimensions(format)
      const layout = computeLayout(dims)
      expect(layout.disclaimerBaseline).toBeLessThan(dims.height - dims.padding)
    }
  })
})

describe('computeLayoutUnified', () => {
  it('las secciones aparecen en orden creciente (square)', () => {
    const layout = computeLayoutUnified(resolveDimensions('square'))
    expect(layout.headerBottom).toBeGreaterThan(layout.headerTop)
    expect(layout.titleBaseline).toBeGreaterThan(layout.headerBottom)
    expect(layout.subtitleBaseline).toBeGreaterThan(layout.titleBaseline)
    expect(layout.oficialLabelBaseline).toBeGreaterThan(layout.subtitleBottom)
    expect(layout.oficialValueBaseline).toBeGreaterThan(
      layout.oficialLabelBaseline,
    )
    expect(layout.footerSeparatorY).toBeGreaterThan(layout.oficialValueBottom)
    expect(layout.disclaimerBaseline).toBeGreaterThan(layout.footerSeparatorY)
  })

  it('story tiene más aire que square en cada gap entre secciones', () => {
    const square = computeLayoutUnified(resolveDimensions('square'))
    const story = computeLayoutUnified(resolveDimensions('story'))
    expect(story.titleBaseline - story.headerBottom).toBeGreaterThan(
      square.titleBaseline - square.headerBottom,
    )
    expect(story.subtitleBaseline - story.titleBottom).toBeGreaterThan(
      square.subtitleBaseline - square.titleBottom,
    )
    expect(story.oficialLabelBaseline - story.subtitleBottom).toBeGreaterThan(
      square.oficialLabelBaseline - square.subtitleBottom,
    )
    expect(story.footerSeparatorY - story.oficialValueBottom).toBeGreaterThan(
      square.footerSeparatorY - square.oficialValueBottom,
    )
  })

  it('nunca se pasa del padding inferior (square y story)', () => {
    for (const format of ['square', 'story'] as const) {
      const dims = resolveDimensions(format)
      const layout = computeLayoutUnified(dims)
      expect(layout.disclaimerBaseline).toBeLessThan(dims.height - dims.padding)
    }
  })

  it('el tramo compartido con computeLayout es idéntico (mismo helper interno)', () => {
    for (const format of ['square', 'story'] as const) {
      const dims = resolveDimensions(format)
      const both = computeLayout(dims)
      const unified = computeLayoutUnified(dims)
      expect(unified.headerTop).toBe(both.headerTop)
      expect(unified.headerBottom).toBe(both.headerBottom)
      expect(unified.titleBaseline).toBe(both.titleBaseline)
      expect(unified.titleBottom).toBe(both.titleBottom)
      expect(unified.subtitleBaseline).toBe(both.subtitleBaseline)
      expect(unified.subtitleBottom).toBe(both.subtitleBottom)
      expect(unified.oficialLabelBaseline).toBe(both.oficialLabelBaseline)
      expect(unified.oficialValueBaseline).toBe(both.oficialValueBaseline)
      expect(unified.oficialValueBottom).toBe(both.oficialValueBottom)
    }
  })
})

// ─── buildRateCardPng: única función impura, requiere fakes de document/canvas/Image ───

function createFakeCtx() {
  return {
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    fillRect: () => {},
    fillText: () => {},
    measureText: (text: string) => ({ width: text.length * 20 }) as TextMetrics,
    drawImage: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arcTo: () => {},
    closePath: () => {},
    fill: () => {},
    stroke: () => {},
    setLineDash: () => {},
  }
}

function createFakeCanvas() {
  const ctx = createFakeCtx()
  return {
    width: 0,
    height: 0,
    getContext: (kind: string) => (kind === '2d' ? ctx : null),
    toBlob: (cb: (b: Blob | null) => void, type?: string) => {
      cb(new Blob([], { type: type ?? 'image/png' }))
    },
  }
}

const fakeDocument = {
  createElement: (tag: string) => {
    if (tag !== 'canvas') {
      throw new Error(`unexpected createElement(${tag})`)
    }
    return createFakeCanvas()
  },
}

class FakeImageSuccess {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 5430
  naturalHeight = 1473
  set src(_value: string) {
    queueMicrotask(() => this.onload?.())
  }
}

class FakeImageFailure {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  set src(_value: string) {
    queueMicrotask(() => this.onerror?.())
  }
}

describe('buildRateCardPng', () => {
  const originalDocument = globalThis.document
  const originalImage = globalThis.Image

  beforeEach(() => {
    globalThis.document = fakeDocument as unknown as Document
    globalThis.Image = FakeImageSuccess as unknown as typeof Image
  })

  afterEach(() => {
    if (originalDocument === undefined) {
      Reflect.deleteProperty(globalThis, 'document')
    } else {
      globalThis.document = originalDocument
    }
    if (originalImage === undefined) {
      Reflect.deleteProperty(globalThis, 'Image')
    } else {
      globalThis.Image = originalImage
    }
  })

  it.each([
    ['square', 'light'],
    ['square', 'dark'],
    ['story', 'light'],
    ['story', 'dark'],
  ] as const)('resuelve un Blob PNG para %s/%s', async (format, theme) => {
    const blob = await buildRateCardPng({
      oficial: 6.96,
      paralelo: 7.5,
      format,
      theme,
    })
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('image/png')
  })

  it('si el logo falla igual resuelve un Blob (nunca rechaza)', async () => {
    globalThis.Image = FakeImageFailure as unknown as typeof Image
    const blob = await buildRateCardPng({
      oficial: 6.96,
      paralelo: 7.5,
      format: 'square',
      theme: 'light',
    })
    expect(blob.type).toBe('image/png')
  })

  it('valores no numéricos no lanzan y resuelven un Blob', async () => {
    const blob = await buildRateCardPng({
      oficial: NaN,
      paralelo: NaN,
      format: 'square',
      theme: 'light',
    })
    expect(blob.type).toBe('image/png')
  })

  it.each([
    ['square', 'light'],
    ['square', 'dark'],
    ['story', 'light'],
    ['story', 'dark'],
  ] as const)(
    'mode unified: resuelve un Blob PNG para %s/%s',
    async (format, theme) => {
      const blob = await buildRateCardPng({
        oficial: 6.96,
        paralelo: 7.5,
        format,
        theme,
        mode: 'unified',
      })
      expect(blob).toBeInstanceOf(Blob)
      expect(blob.type).toBe('image/png')
    },
  )

  it('mode unified: valores no numéricos no lanzan y resuelven un Blob', async () => {
    const blob = await buildRateCardPng({
      oficial: NaN,
      paralelo: NaN,
      format: 'square',
      theme: 'light',
      mode: 'unified',
    })
    expect(blob.type).toBe('image/png')
  })
})
