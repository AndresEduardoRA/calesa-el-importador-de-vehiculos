import { describe, expect, it } from 'vitest'
import {
  outerRingArea,
  polygonCentroid,
} from '@/features/configuracion/lib/polygon-centroid'

describe('polygonCentroid', () => {
  it('un cuadrado centra en su medio', () => {
    const square = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ]
    const c = polygonCentroid({ type: 'Polygon', coordinates: [square] })
    expect(c?.[0]).toBeCloseTo(2)
    expect(c?.[1]).toBeCloseTo(2)
  })

  it('en un MultiPolygon usa el anillo de mayor área', () => {
    const small = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]
    const big = [
      [100, 100],
      [110, 100],
      [110, 110],
      [100, 110],
      [100, 100],
    ]
    const c = polygonCentroid({
      type: 'MultiPolygon',
      coordinates: [[small], [big]],
    })
    expect(c?.[0]).toBeCloseTo(105)
    expect(c?.[1]).toBeCloseTo(105)
  })

  it('un anillo degenerado (área cero) no rompe, devuelve null', () => {
    const degenerate = [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 0],
    ]
    expect(
      polygonCentroid({ type: 'Polygon', coordinates: [degenerate] }),
    ).toBeNull()
  })
})

describe('outerRingArea', () => {
  it('mide el área absoluta del anillo exterior', () => {
    const square = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ]
    expect(outerRingArea([square])).toBeCloseTo(16)
  })
})
