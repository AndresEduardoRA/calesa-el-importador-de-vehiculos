import { renderToStaticMarkup } from 'react-dom/server'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteBuildParams } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import type { CardContext } from '@/features/share/quote-card-definition'
import { QuoteCard } from './quote-card'
import { buildUsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import { buildOfficeCardContext } from '@/features/cotizaciones/lib/card-context/office'
import {
  buildDealerCardContext,
  type DealerCardParams,
} from '@/features/cotizaciones/lib/card-context/dealer'
import { USA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/usa'
import { CHINA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/china'
import { OFFICE_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/office'
import { DEALER_CARD_TEMPLATE_V2 } from '@/features/cotizaciones/lib/card-templates/seed/dealer'

// ─────────────────────────────────────────────────────────────────────────
// La MISMA matriz de casos de `card-template-parity.test.ts`
// (`docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta»), reutilizada por el golden file y por
// su generador (`scripts/gen-card-template-golden.ts`). Hasta la etapa 6 cada
// fixture comparaba `QuoteCard(SEED, context)` contra el HTML de la tarjeta
// legada correspondiente; con las tres tarjetas legadas borradas, lo único
// que queda para comparar es el HTML congelado del golden — este módulo
// produce sólo el lado `QuoteCard`.
// ─────────────────────────────────────────────────────────────────────────

function asCardContext(ctx: object): CardContext {
  return ctx as CardContext
}

export interface Fixture {
  label: string
  html: string
}

const MODES: ExchangeMode[] = ['official', 'blue', 'unified', 'both']
const BOOLS = [true, false]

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
  const html = renderToStaticMarkup(
    QuoteCard({
      definition: USA_CARD_TEMPLATE_V1,
      context: asCardContext(buildUsaCardContext(params)),
    }),
  )
  return { label: `usa: ${label}`, html }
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

export const CHINA_FULL_SNAPSHOT: Record<string, unknown> = {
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

export interface ChinaFixtureParams {
  date: string
  title: string
  asesor: string
  snapshot: Record<string, unknown> | null
  exchangeMode?: ExchangeMode
  showBob?: boolean
  hideCurrency?: boolean
}

export function chinaCardHtml(params: ChinaFixtureParams): string {
  return renderToStaticMarkup(
    QuoteCard({
      definition: CHINA_CARD_TEMPLATE_V1,
      context: asCardContext(buildChinaCardContext(params)),
    }),
  )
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
  const params: ChinaFixtureParams = {
    date: 'Sunday, June 07, 2026',
    title: 'MOTO ELECTRICA XYZ',
    asesor: 'Diego Blanco',
    snapshot,
    ...overrides,
  }
  return { label: `china: ${label}`, html: chinaCardHtml(params) }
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

interface OfficeFixtureParams {
  date: string
  title: string
  asesor: string
  agreedPriceUsd: number
  discountUsd: number
  blueDollar: number
  officialDollar: number
  totalUsd: number
  exchangeMode?: ExchangeMode
  showBob?: boolean
  hideCurrency?: boolean
}

function officeFixture(
  label: string,
  overrides: Partial<OfficeFixtureParams> = {},
): Fixture {
  const params: OfficeFixtureParams = {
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
  const html = renderToStaticMarkup(
    QuoteCard({
      definition: OFFICE_CARD_TEMPLATE_V1,
      context: asCardContext(buildOfficeCardContext(params)),
    }),
  )
  return { label: `office: ${label}`, html }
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

// ── COMPRA DEALER USA ───────────────────────────────────────────────────
// Los dos dorados de la hoja COTIZACIÓN del Excel oficial (TCO 11,84 · TCP
// 12,30, póliza manual): 20 pies con dealer 65.000 → 109.600 y 40 pies con dealer
// 36.000 → 63.460.

const DEALER_20: DealerCardParams = {
  date: 'Sunday, June 07, 2026',
  title: '2025 TOYOTA COROLLA LE',
  asesor: 'Diego Blanco',
  container: 20,
  dealerPrice: 65000,
  fees: 6500,
  transferPercent: 0.04,
  transferUsa: 2860,
  crane: 1200,
  transport: 9000,
  vehicleType: 'hybrid',
  hybridExportCost: 1200,
  commission: 1000,
  documentation: 700,
  nationalization: 23000,
  blueDollar: 12.3,
  officialDollar: 11.84,
  totalUsdBlue: 109600,
  totalUsdNominal: 110460,
  totalBob: 1348078,
}

const DEALER_40: DealerCardParams = {
  ...DEALER_20,
  container: 40,
  dealerPrice: 36000,
  fees: 3600,
  transferUsa: 1584,
  transport: 5300,
  hybridExportCost: 600,
  nationalization: 14000,
  totalUsdBlue: 63460,
  totalUsdNominal: 63984,
  totalBob: 780563.2,
}

function dealerFixture(
  label: string,
  base: DealerCardParams,
  overrides: Partial<DealerCardParams> = {},
): Fixture {
  const html = renderToStaticMarkup(
    QuoteCard({
      definition: DEALER_CARD_TEMPLATE_V2,
      context: asCardContext(buildDealerCardContext({ ...base, ...overrides })),
    }),
  )
  return { label: `dealer: ${label}`, html }
}

function dealerFixtures(): Fixture[] {
  const fixtures: Fixture[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        fixtures.push(
          dealerFixture(
            `20 pies modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            DEALER_20,
            { exchangeMode, showBob, hideCurrency },
          ),
        )
      }
    }
  }
  fixtures.push(dealerFixture('40 pies', DEALER_40, { exchangeMode: 'blue' }))
  fixtures.push(
    dealerFixture('20 pies sin export híbrido', DEALER_20, {
      exchangeMode: 'blue',
      vehicleType: 'auto',
      hybridExportCost: 0,
    }),
  )
  fixtures.push(
    dealerFixture('20 pies sin nacionalización', DEALER_20, {
      exchangeMode: 'blue',
      nationalization: 0,
    }),
  )
  fixtures.push(
    dealerFixture('título vacío', DEALER_20, {
      exchangeMode: 'blue',
      title: '',
    }),
  )
  fixtures.push(
    dealerFixture('título muy largo', DEALER_20, {
      exchangeMode: 'blue',
      title: 'TOYOTA LAND CRUISER PRADO TXL 2.8 DIESEL AUTOMÁTICA 4X4 '.repeat(
        4,
      ),
    }),
  )
  return fixtures
}

export function buildCardTemplateFixtures(): Fixture[] {
  return [
    ...usaFixtures(),
    ...chinaFixtures(),
    ...officeFixtures(),
    ...dealerFixtures(),
  ]
}
