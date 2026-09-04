import { describe, expect, it } from 'vitest'
import {
  centeredPosition,
  clampZoom,
  DEFAULT_MIN_ZOOM,
  MAX_ZOOM,
  wheelZoom,
  zoomFloor,
} from '@/features/share/editor/lib/zoom'

describe('clampZoom', () => {
  it('deja pasar valores dentro de rango', () => {
    expect(clampZoom(1, DEFAULT_MIN_ZOOM)).toBe(1)
  })

  it('no baja del piso', () => {
    expect(clampZoom(0.01, DEFAULT_MIN_ZOOM)).toBe(DEFAULT_MIN_ZOOM)
  })

  it('no sube del máximo', () => {
    expect(clampZoom(10, DEFAULT_MIN_ZOOM)).toBe(MAX_ZOOM)
  })
})

describe('zoomFloor', () => {
  it('usa el piso por defecto cuando el fit ya está por encima', () => {
    expect(zoomFloor(0.5)).toBe(DEFAULT_MIN_ZOOM)
  })

  it('se relaja hasta el fit si el viewport es más chico que el piso', () => {
    expect(zoomFloor(0.02)).toBe(0.02)
  })

  it('cae al piso por defecto si el fit todavía no se midió (0)', () => {
    expect(zoomFloor(0)).toBe(DEFAULT_MIN_ZOOM)
  })
})

describe('centeredPosition', () => {
  it('centra el doc dentro del contenedor a escala 1', () => {
    expect(centeredPosition(800, 600, 400, 200, 1)).toEqual({ x: 200, y: 200 })
  })

  it('escala el doc antes de centrar', () => {
    expect(centeredPosition(800, 600, 400, 200, 0.5)).toEqual({
      x: 300,
      y: 250,
    })
  })
})

describe('wheelZoom', () => {
  it('acerca (deltaY negativo) y mantiene el punto de contenido bajo el puntero', () => {
    const stage = centeredPosition(800, 600, 400, 200, 1)
    const pointer = { x: 200, y: 200 }
    const result = wheelZoom({
      oldScale: 1,
      stageX: stage.x,
      stageY: stage.y,
      pointer,
      deltaY: -1,
      floor: DEFAULT_MIN_ZOOM,
    })
    expect(result.scale).toBeCloseTo(1.08)
    // El punto de contenido bajo el puntero antes del zoom...
    const contentPoint = {
      x: (pointer.x - stage.x) / 1,
      y: (pointer.y - stage.y) / 1,
    }
    // ...sigue bajo el puntero después.
    expect(pointer.x - result.x).toBeCloseTo(contentPoint.x * result.scale)
    expect(pointer.y - result.y).toBeCloseTo(contentPoint.y * result.scale)
  })

  it('aleja (deltaY positivo) reduce la escala', () => {
    const stage = centeredPosition(800, 600, 400, 200, 1)
    const result = wheelZoom({
      oldScale: 1,
      stageX: stage.x,
      stageY: stage.y,
      pointer: { x: 400, y: 300 },
      deltaY: 1,
      floor: DEFAULT_MIN_ZOOM,
    })
    expect(result.scale).toBeCloseTo(1 / 1.08)
  })

  it('clampea contra el piso y el máximo', () => {
    const stage = centeredPosition(800, 600, 400, 200, DEFAULT_MIN_ZOOM)
    const zoomedOut = wheelZoom({
      oldScale: DEFAULT_MIN_ZOOM,
      stageX: stage.x,
      stageY: stage.y,
      pointer: { x: 400, y: 300 },
      deltaY: 1,
      floor: DEFAULT_MIN_ZOOM,
    })
    expect(zoomedOut.scale).toBe(DEFAULT_MIN_ZOOM)

    const stageAtMax = centeredPosition(800, 600, 400, 200, MAX_ZOOM)
    const zoomedIn = wheelZoom({
      oldScale: MAX_ZOOM,
      stageX: stageAtMax.x,
      stageY: stageAtMax.y,
      pointer: { x: 400, y: 300 },
      deltaY: -1,
      floor: DEFAULT_MIN_ZOOM,
    })
    expect(zoomedIn.scale).toBe(MAX_ZOOM)
  })
})
