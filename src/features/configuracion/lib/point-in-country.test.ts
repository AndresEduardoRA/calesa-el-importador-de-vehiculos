import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import {
  geometryBounds,
  resolveCountryFromPoint,
  type PointInCountryFeature,
} from '@/features/configuracion/lib/point-in-country'

/**
 * Corre contra el `world.topo.json` real (no un fixture): es lo que de
 * verdad se sirve al mapa, y point-in-polygon es exactamente el tipo de
 * lógica donde un fixture "a mano" puede pasar los tests y romperse igual
 * contra los datos reales (bordes, MultiPolygon con islas, etc.).
 */
function loadRealWorldFeatures(): PointInCountryFeature[] {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), 'public/geo/world.topo.json'), 'utf8'),
  )
  const fc = feature(raw, raw.objects.countries) as unknown as {
    features: PointInCountryFeature[]
  }
  return fc.features
}

const world = loadRealWorldFeatures()

describe('resolveCountryFromPoint — contra world.topo.json real', () => {
  it('resuelve un punto en Chile', () => {
    expect(resolveCountryFromPoint(-33.45, -70.67, world)).toEqual({
      cc: 'CL',
      label: 'Chile',
    })
  })

  it('resuelve un punto en Estados Unidos', () => {
    expect(resolveCountryFromPoint(39.0, -98.0, world)).toEqual({
      cc: 'US',
      label: 'Estados Unidos',
    })
  })

  it('resuelve un punto en China', () => {
    expect(resolveCountryFromPoint(39.9, 116.4, world)).toEqual({
      cc: 'CN',
      label: 'China',
    })
  })

  it('mar abierto no es ningún país', () => {
    expect(resolveCountryFromPoint(0, -140, world)).toBeNull()
    expect(resolveCountryFromPoint(-40, -20, world)).toBeNull()
  })

  it('cerca de una frontera cae del lado correcto', () => {
    // Arica, extremo norte de Chile, a ~30 km de la frontera con Perú.
    expect(resolveCountryFromPoint(-18.48, -70.31, world)).toEqual({
      cc: 'CL',
      label: 'Chile',
    })
    // Tacna, del otro lado de esa misma frontera, ya en Perú.
    expect(resolveCountryFromPoint(-18.02, -70.25, world)).toEqual({
      cc: 'PE',
      label: 'Perú',
    })
  })

  it('un país fuera del recorte de world.topo.json no resuelve — no explota', () => {
    // Francia no está entre los ~18 países que trae el archivo hoy.
    expect(resolveCountryFromPoint(46.6, 2.2, world)).toBeNull()
  })
})

describe('resolveCountryFromPoint — geometría sintética', () => {
  const donut: PointInCountryFeature = {
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
        [
          [4, 4],
          [6, 4],
          [6, 6],
          [4, 6],
          [4, 4],
        ],
      ],
    },
    properties: { cc: 'AR' },
  }

  it('un punto dentro de un agujero no resuelve', () => {
    expect(resolveCountryFromPoint(5, 5, [donut])).toBeNull()
  })

  it('un punto en el anillo exterior, fuera del agujero, sí resuelve', () => {
    expect(resolveCountryFromPoint(1, 1, [donut])).toEqual({
      cc: 'AR',
      label: 'Argentina',
    })
  })

  it('MultiPolygon: resuelve si el punto cae en cualquiera de sus partes', () => {
    const multi: PointInCountryFeature = {
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
              [0, 0],
            ],
          ],
          [
            [
              [10, 10],
              [11, 10],
              [11, 11],
              [10, 11],
              [10, 10],
            ],
          ],
        ],
      },
      properties: { cc: 'CL' },
    }
    expect(resolveCountryFromPoint(0.5, 0.5, [multi])?.cc).toBe('CL')
    expect(resolveCountryFromPoint(10.5, 10.5, [multi])?.cc).toBe('CL')
    expect(resolveCountryFromPoint(5, 5, [multi])).toBeNull()
  })

  it('un polígono sin properties.cc no resuelve — no explota', () => {
    const noCc: PointInCountryFeature = {
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      properties: {},
    }
    expect(resolveCountryFromPoint(0.5, 0.5, [noCc])).toBeNull()
  })

  it('sigue probando el resto de las features tras una sin properties.cc', () => {
    const noCc: PointInCountryFeature = {
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      properties: {},
    }
    const chile: PointInCountryFeature = {
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      properties: { cc: 'CL' },
    }
    expect(resolveCountryFromPoint(0.5, 0.5, [noCc, chile])).toEqual({
      cc: 'CL',
      label: 'Chile',
    })
  })
})

describe('geometryBounds', () => {
  it('calcula el bbox de un Polygon', () => {
    expect(
      geometryBounds({
        type: 'Polygon',
        coordinates: [
          [
            [-10, -5],
            [10, -5],
            [10, 5],
            [-10, 5],
            [-10, -5],
          ],
        ],
      }),
    ).toEqual([
      [-10, -5],
      [10, 5],
    ])
  })

  it('une el bbox de todas las partes de un MultiPolygon', () => {
    expect(
      geometryBounds({
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
              [0, 0],
            ],
          ],
          [
            [
              [5, 5],
              [6, 5],
              [6, 6],
              [5, 6],
              [5, 5],
            ],
          ],
        ],
      }),
    ).toEqual([
      [0, 0],
      [6, 6],
    ])
  })
})
