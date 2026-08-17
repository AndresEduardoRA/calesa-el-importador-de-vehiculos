import type { DepreciationScope } from '@/features/configuracion/types'

/** Una pill de la tabla de depreciación: el año y el factor que aplica. */
export interface DepreciationEntry {
  year: number
  factor: number
}

/**
 * Las tres tablas de depreciación ya agrupadas por variante, tal como las
 * consume el cotizador. Las produce `getDepreciationFactors()`.
 */
export type DepreciationTables = Record<DepreciationScope, DepreciationEntry[]>

export const DP_BY_YEAR: { year: number; factor: number }[] = [
  { year: 2026, factor: 1.0 },
  { year: 2025, factor: 0.8 },
  { year: 2024, factor: 0.64 },
  { year: 2023, factor: 0.512 },
  { year: 2022, factor: 0.41 },
  { year: 2021, factor: 0.328 },
  { year: 2020, factor: 0.328 },
  { year: 2019, factor: 0.328 },
  { year: 2018, factor: 0.326 },
]

export const DP_BY_YEAR_CHINA: { year: number; factor: number }[] = [
  { year: 2026, factor: 1.0 },
  { year: 2025, factor: 0.8 },
  { year: 2024, factor: 0.64 },
  { year: 2023, factor: 0.512 },
  { year: 2022, factor: 0.41 },
  { year: 2021, factor: 0.328 },
  { year: 2020, factor: 0.328 },
  { year: 2019, factor: 0.328 },
  { year: 2018, factor: 0.326 },
]

export const DP_BY_YEAR_MOTO: { year: number; factor: number }[] = [
  { year: 2026, factor: 5 },
  { year: 2025, factor: 10 },
  { year: 2024, factor: 20 },
  { year: 2023, factor: 25 },
  { year: 2022, factor: 30 },
  { year: 2021, factor: 30 },
  { year: 2020, factor: 30 },
  { year: 2019, factor: 30 },
  { year: 2018, factor: 30 },
]
