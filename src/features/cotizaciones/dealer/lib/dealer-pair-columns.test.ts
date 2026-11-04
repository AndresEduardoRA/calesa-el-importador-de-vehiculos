import { describe, expect, it } from 'vitest'

import type { DealerFormulaParams } from '@/features/configuracion/lib/quote-formula'

import {
  computeDealerQuote,
  dealerPairRows,
  dealerQuoteRow,
  defaultDealerInputs,
  defaultDealerPairInputs,
} from './build-quote-dealer'
import {
  DEALER_PAIR_IDENTITY_COLUMNS,
  DEALER_PAIR_LIFECYCLE_COLUMNS,
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_SHARED_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from './dealer-pair-columns'

/**
 * Las listas de columnas de la pareja 20/40 (docs/dealer-pareja.md §1.1 y
 * §3.3) tienen que cubrir TODO lo que `dealerQuoteRow` escribe, y no
 * solaparse: lo que se escapa de las dos listas es una columna que una pareja
 * podría guardar distinta en cada fila sin que el trigger lo note.
 *
 * Que sean las mismas que las del SQL lo fija
 * `test/sql-parity/dealer-pair.sql-parity.test.ts`.
 */

const V1: DealerFormulaParams = {
  quote_dealer_transport_20: 9000,
  quote_dealer_transport_40: 5300,
  quote_dealer_hybrid_export_20: 1200,
  quote_dealer_hybrid_export_40: 600,
  quote_dealer_fees_percent: 0.1,
  quote_dealer_crane: 1200,
  quote_dealer_commission: 1000,
  quote_dealer_documentation: 700,
  quote_transfer_percent: 0.04,
  quote_gasoline_dp_factor: 1,
  quote_sure_percent: 0.02,
  quote_flete: 900,
  quote_gto_pto: 35,
  quote_gto_garage: 200,
  quote_utility: 20,
  quote_policy_garage_invoice: 100,
  quote_policy_agencia: 150,
  quote_policy_gas_and_sao: 70,
  quote_policy_sales_invoice: 300,
  quote_policy_storage: 160,
  quote_ga_percent: 0.05,
  quote_iva_percent: 0.1494,
  quote_ice_percent: 0.15,
}

const RATES = { official_dollar: 11.84, blue_dollar: 12.3 }

/** Las claves que `dealerQuoteRow` escribe, para el contenedor y la póliza dados. */
function rowKeys(container: 20 | 40, policyManual: number | null): string[] {
  const i = {
    ...defaultDealerInputs(V1, RATES, container),
    dealer_price: 65000,
    policy_manual_usd: policyManual,
  }
  return Object.keys(dealerQuoteRow(i, computeDealerQuote(i)))
}

const asStrings = (list: readonly string[]): string[] => [...list]

describe('columnas de la pareja dealer', () => {
  it('ninguna lista repite una columna', () => {
    for (const list of [
      DEALER_PAIR_SHARED_COLUMNS,
      DEALER_PAIR_LIFECYCLE_COLUMNS,
      DEALER_PAIR_PER_CONTAINER_COLUMNS,
      DEALER_PAIR_IDENTITY_COLUMNS,
    ]) {
      expect(new Set(list).size).toBe(list.length)
    }
  })

  it('lo que cambia con el contenedor no se compara: es exactamente lo que lleva cada fila', () => {
    expect(asStrings(DEALER_PAIR_PER_CONTAINER_COLUMNS)).toEqual([
      'transport',
      'hybrid_export_cost',
      'computed_total_usd',
      'computed_total_bob',
      'computed_total_usd_blue',
    ])
    for (const c of DEALER_PAIR_PER_CONTAINER_COLUMNS) {
      expect(asStrings(DEALER_PAIR_SHARED_COLUMNS)).not.toContain(c)
    }
  })

  it('el ciclo de vida son compartidas, y la RPC escribe el resto', () => {
    for (const c of DEALER_PAIR_LIFECYCLE_COLUMNS) {
      expect(asStrings(DEALER_PAIR_SHARED_COLUMNS)).toContain(c)
      expect(asStrings(DEALER_PAIR_WRITTEN_SHARED_COLUMNS)).not.toContain(c)
    }
    expect(DEALER_PAIR_WRITTEN_SHARED_COLUMNS.length).toBe(
      DEALER_PAIR_SHARED_COLUMNS.length - DEALER_PAIR_LIFECYCLE_COLUMNS.length,
    )
  })

  it('la pareja y el contenedor nunca se escriben ni se comparan por columna', () => {
    for (const list of [
      DEALER_PAIR_SHARED_COLUMNS,
      DEALER_PAIR_PER_CONTAINER_COLUMNS,
    ]) {
      expect(asStrings(list)).not.toContain('dealer_pair_id')
      expect(asStrings(list)).not.toContain('dealer_container')
      expect(asStrings(list)).not.toContain('import_source')
    }
  })

  it.each([
    [20, null],
    [40, null],
    [20, 23000],
    [40, 23000],
  ] as const)(
    'cubre cada clave de dealerQuoteRow (%i pies, póliza manual %s)',
    (container, manual) => {
      const covered = new Set<string>([
        ...DEALER_PAIR_IDENTITY_COLUMNS,
        ...DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
        ...DEALER_PAIR_PER_CONTAINER_COLUMNS,
      ])
      const keys = rowKeys(container, manual)
      expect(keys.filter((k) => !covered.has(k))).toEqual([])
    },
  )

  it('toda columna que la RPC escribe sale de dealerPairRows, salvo la plantilla, que fija la action', () => {
    const rows = dealerPairRows(
      { ...defaultDealerPairInputs(V1, RATES), dealer_price: 65000 },
      { title: 'RAV4' },
      { pairId: 'pair-1', destination: 'Miami' },
    )
    const keys = new Set(Object.keys(rows[20]))
    const written = [
      ...DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
      ...DEALER_PAIR_PER_CONTAINER_COLUMNS,
    ] as string[]
    expect(written.filter((c) => !keys.has(c))).toEqual([
      'card_template_version_id',
    ])
  })

  it('lo único que dealerPairRows suma a dealerQuoteRow es la pareja y el destino, y la pareja no se escribe por columna', () => {
    const rows = dealerPairRows(
      { ...defaultDealerPairInputs(V1, RATES), dealer_price: 65000 },
      { title: 'RAV4' },
      { pairId: 'pair-1', destination: null },
    )
    const base = new Set(rowKeys(20, null))
    expect(
      Object.keys(rows[20])
        .filter((k) => !base.has(k))
        .sort(),
    ).toEqual(['dealer_destination', 'dealer_pair_id'])
  })
})
