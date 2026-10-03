import { describe, expect, it } from 'vitest'
import { resolveLine } from './quote-engine'
import { buildLiveSnapshot, type LiveConfig } from './quote-config-snapshot'

const CONFIG: LiveConfig = {
  settings: {
    id: 4,
    importFactor: 1.15,
    localSurcharge: 0.04,
    localRounding: 'integer',
  },
  brackets: [
    { minCost: 100, maxCost: 300, amount: 40, currency: 'USD', isActive: true },
    { minCost: 0, maxCost: 100, amount: 30, currency: 'USD', isActive: true },
    {
      minCost: 300,
      maxCost: 500,
      amount: 70,
      currency: 'USD',
      isActive: false,
    },
    { minCost: 0, maxCost: 500, amount: 300, currency: 'BOB', isActive: true },
  ],
  boxRates: [
    {
      partTypeId: 'a',
      partTypeName: 'Parachoque',
      amount: 150,
      currency: 'USD',
    },
    {
      partTypeId: 'a',
      partTypeName: 'Parachoque',
      amount: 1000,
      currency: 'BOB',
    },
  ],
  boxSizes: [
    { amount: 40, currency: 'USD', isActive: true },
    { amount: 20, currency: 'USD', isActive: true },
    { amount: 99, currency: 'USD', isActive: false },
    { amount: 160, currency: 'BOB', isActive: true },
  ],
}

describe('buildLiveSnapshot: la misma regla que create_part_quote', () => {
  it('copia sólo lo de la moneda, sólo tramos y tamaños activos, ordenados', () => {
    const s = buildLiveSnapshot(CONFIG, 'USD')
    expect(s).toEqual({
      version: 1,
      currency: 'USD',
      settings: {
        id: 4,
        importFactor: 1.15,
        localSurcharge: 0.04,
        localRounding: 'integer',
      },
      brackets: [
        { minCost: 0, maxCost: 100, amount: 30 },
        { minCost: 100, maxCost: 300, amount: 40 },
      ],
      boxRates: [{ partTypeId: 'a', partTypeName: 'Parachoque', amount: 150 }],
      boxSizes: [20, 40],
    })
  })

  it('una cotización en BOB usa sólo lo de BOB', () => {
    const s = buildLiveSnapshot(CONFIG, 'BOB')
    expect(s?.brackets).toEqual([{ minCost: 0, maxCost: 500, amount: 300 }])
    expect(s?.boxRates[0]?.amount).toBe(1000)
    expect(s?.boxSizes).toEqual([160])
  })

  it('una moneda sin nada cargado es null: «Falta configurar en BOB»', () => {
    expect(
      buildLiveSnapshot(
        { ...CONFIG, brackets: [], boxRates: [], boxSizes: [] },
        'BOB',
      ),
    ).toBeNull()
    // Con un solo tamaño ya se cotiza: lo que falte se pide.
    expect(
      buildLiveSnapshot(
        {
          ...CONFIG,
          brackets: [],
          boxRates: [],
          boxSizes: [{ amount: 20, currency: 'BOB', isActive: true }],
        },
        'BOB',
      ),
    ).not.toBeNull()
  })

  it('el motor calcula sobre ella como sobre la foto guardada (costo 0 incluido)', () => {
    const s = buildLiveSnapshot(CONFIG, 'USD')
    expect(s).not.toBeNull()
    const line = resolveLine(s!, {
      block: 'import',
      partTypeId: 'a',
      cost: 0,
      logisticsOverride: null,
      boxOverride: null,
    })
    expect(line.total).toBe(180)
  })
})
