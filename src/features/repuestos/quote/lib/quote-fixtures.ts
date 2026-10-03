/**
 * Una foto de configuración con las filas reales de la planilla, para los tests de las
 * líneas y de la referencia. No es un test (sin `.test`): lo importan los que lo son.
 */
import type { QuoteSnapshot } from './quote-snapshot'

export const TIPO_PARACHOQUE = '11111111-1111-4111-8111-111111111111'
export const TIPO_FENDER = '22222222-2222-4222-8222-222222222222'
export const TIPO_FARO = '33333333-3333-4333-8333-333333333333'

export function planillaSnapshot(
  overrides: { localRounding?: 'none' | 'integer' } = {},
): QuoteSnapshot {
  return {
    version: 1,
    currency: 'USD',
    settings: {
      id: 1,
      importFactor: 1.15,
      localSurcharge: 0.04,
      localRounding: overrides.localRounding ?? 'integer',
    },
    brackets: [
      [0, 100, 30],
      [100, 300, 40],
      [300, 500, 70],
      [500, 700, 80],
      [700, 1000, 100],
      [1000, 2000, 200],
      [2000, 3000, 300],
      [3000, 4000, 400],
      [4000, 5000, 500],
      [5000, 6000, 600],
    ].map(([minCost, maxCost, amount]) => ({
      minCost: minCost as number,
      maxCost: maxCost as number,
      amount: amount as number,
    })),
    boxRates: [
      { partTypeId: TIPO_PARACHOQUE, partTypeName: 'Parachoque', amount: 150 },
      { partTypeId: TIPO_FENDER, partTypeName: 'Fender', amount: 100 },
    ],
    boxSizes: [20, 40, 50, 60, 100, 150, 200],
  }
}
