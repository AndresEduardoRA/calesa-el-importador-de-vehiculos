/**
 * La foto de la configuración con la que se calculó una cotización de repuestos
 * (`part_quotes.config_snapshot`, B10 de `docs/DECISIONES.md` › «Repuestos»). La arma
 * `create_part_quote` en la base, en snake_case y con UNA moneda; esto la lee y la
 * valida para que el motor (`quote-engine.ts`) trabaje sobre ella y **nunca sobre la
 * configuración viva**: cambiar los tramos, las cajas o los factores después no
 * altera una cotización guardada. Puro: sin I/O ni React.
 */

import type { PartCurrency } from '@/types/database'
import { isPartCurrency } from '../../lib/money'

/** Cómo se redondea el total de una línea local (`part_quote_settings.local_rounding`). */
export type LocalRounding = 'none' | 'integer'

export const LOCAL_ROUNDINGS: readonly LocalRounding[] = ['none', 'integer']

export function isLocalRounding(value: unknown): value is LocalRounding {
  return value === 'none' || value === 'integer'
}

/** «Más de `minCost` y hasta `maxCost` inclusive» → `amount` de logística. */
export interface SnapshotBracket {
  minCost: number
  maxCost: number
  amount: number
}

/** La caja de un tipo de pieza. */
export interface SnapshotBoxRate {
  partTypeId: string
  partTypeName: string
  amount: number
}

export interface QuoteSnapshot {
  version: 1
  /** La moneda de TODA la cotización: los tramos, cajas y tamaños son de ésta. */
  currency: PartCurrency
  settings: {
    /** La versión de `part_quote_settings` que se copió. */
    id: number
    /** El multiplicador sobre el costo de un importado (×1,15 → 1.15). */
    importFactor: number
    /** El recargo de un local (+4 % → 0.04). */
    localSurcharge: number
    localRounding: LocalRounding
  }
  /** Ordenados por límite inferior. */
  brackets: SnapshotBracket[]
  boxRates: SnapshotBoxRate[]
  /** Los tamaños de caja estándar, de menor a mayor. */
  boxSizes: number[]
}

function fail(message: string): never {
  throw new Error(`config_snapshot inválido: ${message}`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Un número que la base manda como número o como texto (`numeric`). */
function num(value: unknown, what: string): number {
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    return fail(`${what} no es un número`)
  }
  return n
}

function list(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) {
    return fail(`${what} no es una lista`)
  }
  return value
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) {
    return fail(`${what} no es un objeto`)
  }
  return value
}

/**
 * Lee el `config_snapshot` tal como lo guarda la base. Falla —con un mensaje que
 * dice qué campo— si la forma no es la que arma `create_part_quote`: una
 * cotización cuya foto no se entiende no se calcula a ciegas.
 */
export function parseQuoteSnapshot(raw: unknown): QuoteSnapshot {
  const root = record(raw, 'la raíz')
  if (root['version'] !== 1) {
    return fail(`versión ${String(root['version'])} desconocida`)
  }
  const currency = root['currency']
  if (!isPartCurrency(currency)) {
    return fail('la moneda no es USD ni BOB')
  }
  const settings = record(root['settings'], 'settings')
  const rounding = settings['local_rounding']
  if (!isLocalRounding(rounding)) {
    return fail('local_rounding no es none ni integer')
  }
  const importFactor = num(settings['import_factor'], 'import_factor')
  if (importFactor <= 0) {
    return fail('import_factor tiene que ser mayor que 0')
  }
  const localSurcharge = num(settings['local_surcharge'], 'local_surcharge')
  if (localSurcharge < 0) {
    return fail('local_surcharge no puede ser negativo')
  }

  const brackets = list(root['brackets'], 'brackets')
    .map((b) => {
      const row = record(b, 'un tramo')
      return {
        minCost: num(row['min_cost'], 'min_cost'),
        maxCost: num(row['max_cost'], 'max_cost'),
        amount: num(row['amount'], 'el monto del tramo'),
      }
    })
    .sort((a, b) => a.minCost - b.minCost)

  const boxRates = list(root['box_rates'], 'box_rates').map((r) => {
    const row = record(r, 'una caja')
    const partTypeId = row['part_type_id']
    if (typeof partTypeId !== 'string' || partTypeId === '') {
      return fail('una caja no tiene part_type_id')
    }
    const partTypeName = row['part_type_name']
    return {
      partTypeId,
      partTypeName: typeof partTypeName === 'string' ? partTypeName : '',
      amount: num(row['amount'], 'el monto de la caja'),
    }
  })

  const boxSizes = list(root['box_sizes'], 'box_sizes')
    .map((s) => num(record(s, 'un tamaño')['amount'], 'el monto del tamaño'))
    .sort((a, b) => a - b)

  return {
    version: 1,
    currency,
    settings: {
      id: num(settings['id'], 'settings.id'),
      importFactor,
      localSurcharge,
      localRounding: rounding,
    },
    brackets,
    boxRates,
    boxSizes,
  }
}
