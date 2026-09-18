import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import {
  buildQuoteExportData,
  type QuoteBuildParams,
} from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import { OfficeQuoteExportCard } from '@/features/cotizaciones/office/components/quote/client-quote-result-image'
import { buildOfficeExportData } from '@/features/cotizaciones/office/lib/build-quote-office-export-data'
import type { CardContext } from '@/features/share/quote-card-definition'
import { QuoteCard } from './quote-card'
import { buildUsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import { buildOfficeCardContext } from '@/features/cotizaciones/lib/card-context/office'
import { USA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/usa'
import { CHINA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/china'
import { OFFICE_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/office'

// Los builders devuelven `XCardContext` (claves obligatorias, para la
// exhaustividad del catálogo — ver `lib/card-variables/*`), no la bolsa
// suelta `CardContext` que espera el renderer (interfaces sin índice de
// firma no son asignables a `Record<string, …>` en TypeScript sin cast).
// Producción hará esta misma conversión al conectar `resolveExportTemplate`
// (etapa 4); acá es sólo del lado del test.
function asCardContext(ctx: object): CardContext {
  return ctx as CardContext
}

/**
 * Test de equivalencia (docs/plantillas-cotizacion.md §7.2): igualdad de HTML
 * renderizado, EXACTA, en node, sin jsdom. Compara cada uno de los tres
 * `client-quote-result-image.tsx` (la verdad) contra `QuoteCard(SEED, context)`
 * (el renderer nuevo) con la MISMA cotización de entrada.
 *
 * Regla de oro: si la única diferencia es espacio en blanco colapsable, se
 * corrige el TEXTO DE LA SEMILLA — nunca se afloja esta comparación a HTML
 * normalizado. El caso «primer grupo vacío» de China difiere a propósito
 * (ver el `it` dedicado al final) y se afirma con el valor NUEVO.
 */

const MODES: ExchangeMode[] = ['official', 'blue', 'unified', 'both']
const BOOLS = [true, false]

interface Fixture {
  label: string
  legacy: string
  nuevo: string
}

// ── USA ──────────────────────────────────────────────────────────────────

const USA_BASE: QuoteBuildParams = {
  quoteId: 'usa-fixture',
  date: 'Sunday, June 07, 2026',
  vehicleType: 'auto',
  kind: 'preliminary',
  title: '2025 TOYOTA COROLLA LE',
  asesor: 'Diego Blanco',
  auction: 12000,
  transfer_percent: 0.03,
  crane: 250,
  hybrid_export_cost: 0,
  transport: 900,
  commission: 300,
  documentation: 120,
  special_usa_account_enabled: false,
  special_usa_account: 0,
  blue_dollar: 9.6,
  official_dollar: 6.97,
  computed_fees: 450,
  computed_transfer_usa: 360,
  computed_policy: 1800,
  computed_tax_ga: 100,
  computed_tax_ice: 50,
  computed_tax_iva: 200,
  computed_total_usd_blue: 15680,
  computed_total_bob: 150528,
  computed_total_usd: 15230,
}

function usaFixture(
  label: string,
  overrides: Partial<QuoteBuildParams>,
): Fixture {
  const params: QuoteBuildParams = { ...USA_BASE, ...overrides }
  const legacy = renderToStaticMarkup(
    QuoteExportCard({ data: buildQuoteExportData(params) }),
  )
  const nuevo = renderToStaticMarkup(
    QuoteCard({
      definition: USA_CARD_TEMPLATE_V1,
      context: asCardContext(buildUsaCardContext(params)),
    }),
  )
  return { label: `usa: ${label}`, legacy, nuevo }
}

function usaFixtures(): Fixture[] {
  const fixtures: Fixture[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        fixtures.push(
          usaFixture(
            `modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            {
              exchangeMode,
              showBob,
              hideCurrency,
            },
          ),
        )
      }
    }
  }
  for (const vehicleType of ['auto', 'moto', 'hybrid', 'usa_chile']) {
    for (const kind of ['preliminary', 'final']) {
      const extra: Partial<QuoteBuildParams> =
        vehicleType === 'auto' && kind === 'final'
          ? { special_usa_account_enabled: true, special_usa_account: 500 }
          : vehicleType === 'hybrid' && kind === 'final'
            ? { showParticipationGuarantee: false, hybrid_export_cost: 180 }
            : {}
      fixtures.push(
        usaFixture(`vehicleType=${vehicleType} kind=${kind}`, {
          vehicleType,
          kind,
          ...extra,
        }),
      )
    }
  }
  return fixtures
}

// ── CHINA ────────────────────────────────────────────────────────────────

const CHINA_FULL_SNAPSHOT: Record<string, unknown> = {
  purchase_china: 8000,
  export_docs: 150,
  transfer: 320,
  crane: 200,
  transport: 700,
  deconsolidation: 180,
  land_transport: 260,
  logistics_commission: 240,
  entry_docs: 90,
  policy_usd: 900,
  tc_paralelo: 9.6,
  tc_oficial: 6.97,
  total_usd: 11040,
  total_bob: 105984,
}

function chinaFixture(
  label: string,
  snapshot: Record<string, unknown> | null,
  overrides: {
    exchangeMode?: ExchangeMode
    showBob?: boolean
    hideCurrency?: boolean
  } = {},
): Fixture {
  const params = {
    quoteId: 'china-fixture',
    date: 'Sunday, June 07, 2026',
    title: 'MOTO ELECTRICA XYZ',
    asesor: 'Diego Blanco',
    snapshot,
    ...overrides,
  }
  const legacy = renderToStaticMarkup(
    ChinaQuoteExportCard({ data: buildChinaExportData(params) }),
  )
  const nuevo = renderToStaticMarkup(
    QuoteCard({
      definition: CHINA_CARD_TEMPLATE_V1,
      context: asCardContext(buildChinaCardContext(params)),
    }),
  )
  return { label: `china: ${label}`, legacy, nuevo }
}

function chinaFixtures(): Fixture[] {
  const fixtures: Fixture[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        fixtures.push(
          chinaFixture(
            `modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            CHINA_FULL_SNAPSHOT,
            { exchangeMode, showBob, hideCurrency },
          ),
        )
      }
    }
  }
  fixtures.push(
    chinaFixture('sin grupo de póliza', {
      ...CHINA_FULL_SNAPSHOT,
      policy_usd: 0,
    }),
  )
  // Caso real: snapshot anterior a 20260917150000 (sin deconsolidation/land_transport).
  const preMigrationSnapshot = { ...CHINA_FULL_SNAPSHOT }
  delete preMigrationSnapshot.deconsolidation
  delete preMigrationSnapshot.land_transport
  fixtures.push(
    chinaFixture(
      'snapshot sin deconsolidation/land_transport',
      preMigrationSnapshot,
    ),
  )
  fixtures.push(
    chinaFixture(
      'todos los valores en 0',
      Object.fromEntries(Object.keys(CHINA_FULL_SNAPSHOT).map((k) => [k, 0])),
    ),
  )
  fixtures.push(chinaFixture('china_snapshot = null', null))
  return fixtures
}

// ── OFICINA ──────────────────────────────────────────────────────────────

function officeFixture(
  label: string,
  overrides: Partial<Parameters<typeof buildOfficeExportData>[0]> = {},
): Fixture {
  const params = {
    quoteId: 'office-fixture',
    date: 'Sunday, June 07, 2026',
    title: '2022 TOYOTA HILUX',
    asesor: 'Diego Blanco',
    agreedPriceUsd: 22000,
    discountUsd: 0,
    blueDollar: 9.6,
    officialDollar: 6.97,
    totalUsd: 22000,
    ...overrides,
  }
  const legacy = renderToStaticMarkup(
    OfficeQuoteExportCard({ data: buildOfficeExportData(params) }),
  )
  const nuevo = renderToStaticMarkup(
    QuoteCard({
      definition: OFFICE_CARD_TEMPLATE_V1,
      context: asCardContext(buildOfficeCardContext(params)),
    }),
  )
  return { label: `office: ${label}`, legacy, nuevo }
}

function officeFixtures(): Fixture[] {
  const fixtures: Fixture[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        fixtures.push(
          officeFixture(
            `modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            {
              exchangeMode,
              showBob,
              hideCurrency,
            },
          ),
        )
      }
    }
  }
  fixtures.push(officeFixture('con descuento', { discountUsd: 1500 }))
  return fixtures
}

const FIXTURES = [...usaFixtures(), ...chinaFixtures(), ...officeFixtures()]

describe('card-template-parity: QuoteCard(SEED, context) === tarjeta legada', () => {
  it.each(FIXTURES)('$label', ({ legacy, nuevo }) => {
    expect(nuevo).toBe(legacy)
  })

  it('fija la cantidad de fixtures — que nadie borre un caso sin darse cuenta', () => {
    expect(FIXTURES.length).toBe(61)
  })

  it('china: "primer grupo vacío" difiere A PROPÓSITO (docs/plantillas-cotizacion.md §3.3)', () => {
    // Sin nada en el primer grupo (paralelo · 1er pago), la tarjeta legada
    // recalcula el color de banda POR POSICIÓN (bandColor/parallelIndexByGroup):
    // el 2do grupo paralelo pasa a ocupar el índice 0 y se pinta VERDE. La
    // plantilla nueva fija el color POR GRUPO (`band: 'cream'` en el propio
    // `segundo-pago`, literal): sigue crema aunque el 1er grupo esté vacío.
    // Es el cambio de comportamiento que el propio documento declara y acepta
    // (§3.3) a cambio de que el color de un grupo sea editable sin ambigüedad.
    const snapshot: Record<string, unknown> = {
      ...CHINA_FULL_SNAPSHOT,
      purchase_china: 0,
      export_docs: 0,
      transfer: 0,
    }
    const params = {
      quoteId: 'china-empty-first-group',
      date: 'Sunday, June 07, 2026',
      title: 'MOTO ELECTRICA XYZ',
      asesor: 'Diego Blanco',
      snapshot,
    }
    const legacy = renderToStaticMarkup(
      ChinaQuoteExportCard({ data: buildChinaExportData(params) }),
    )
    const nuevo = renderToStaticMarkup(
      QuoteCard({
        definition: CHINA_CARD_TEMPLATE_V1,
        context: asCardContext(buildChinaCardContext(params)),
      }),
    )

    expect(nuevo).not.toBe(legacy)
    // Legado: el 2do grupo paralelo se vuelve "índice 0" ⇒ banda verde (#92D050).
    expect(legacy).toContain('background:#92D050')
    // Nuevo: el 2do grupo mantiene su banda literal, crema (#FCE4D6).
    expect(nuevo).toContain('background:#FCE4D6')
  })
})
