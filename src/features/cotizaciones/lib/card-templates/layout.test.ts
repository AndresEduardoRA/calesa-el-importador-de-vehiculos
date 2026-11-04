// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CardContext,
  HideRule,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteBuildParams } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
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
import { QuoteCard } from '@/features/cotizaciones/components/quote-card-template/quote-card'
import { CHINA_FULL_SNAPSHOT } from '@/features/cotizaciones/components/quote-card-template/card-template-fixtures'
import golden from '@/features/cotizaciones/components/quote-card-template/card-template-golden.json'
import { layoutOf, matchLayoutToTable, type CardLayout } from './layout'

// ─────────────────────────────────────────────────────────────────────────
// El riesgo que describe la decisión 1 del plan es que el recorrido de
// `layoutOf` se desalinee en silencio del que hace `QuoteCard`. Esta suite
// lo ata contra los 82 casos reales, leídos del golden CONGELADO
// (`card-template-golden.json`, generado por `pnpm gen:card-template-golden`
// y revisado a mano) — no de `buildCardTemplateFixtures()` recalculado en
// vivo, que sería una segunda verdad que nunca podría desalinearse del
// propio archivo que se supone que vigila.
//
// No se puede importar la generación de parámetros de esos 82 casos
// (`usaFixture`, `chinaFixture`, `officeFixture` no están exportadas; viven
// dentro de `components/quote-card-template/`, que este frente no toca ni un
// byte — es el renderer congelado, §1 del plan). Por eso la matriz de abajo
// reconstruye esos mismos valores. Lo que evita que sea una copia silenciosa
// de la verdad es CONTRA QUÉ se compara: el HTML reconstruido se cruza por
// etiqueta con el HTML del `.json` commiteado, no con una nueva pasada del
// generador. Si alguien edita `card-template-golden.json` a mano (o el
// generador cambia y el archivo commiteado queda desactualizado), el HTML
// reconstruido ya no va a coincidir con lo que quedó escrito ahí, y el test
// se pone en rojo — se puede comprobar editando una entrada del `.json` sin
// volver a generarlo.
// ─────────────────────────────────────────────────────────────────────────

interface LayoutCase {
  label: string
  definition: QuoteCardDefinition
  context: CardContext
}

const MODES: ExchangeMode[] = ['official', 'blue', 'unified', 'both']
const BOOLS = [true, false]

function asCardContext(ctx: object): CardContext {
  return ctx as CardContext
}

// ── USA — mismos valores que USA_BASE en card-template-fixtures.ts ────────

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

function usaCase(
  label: string,
  overrides: Partial<QuoteBuildParams>,
): LayoutCase {
  const params: QuoteBuildParams = { ...USA_BASE, ...overrides }
  return {
    label: `usa: ${label}`,
    definition: USA_CARD_TEMPLATE_V1,
    context: asCardContext(buildUsaCardContext(params)),
  }
}

function usaCases(): LayoutCase[] {
  const cases: LayoutCase[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        cases.push(
          usaCase(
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
      cases.push(
        usaCase(`vehicleType=${vehicleType} kind=${kind}`, {
          vehicleType,
          kind,
          ...extra,
        }),
      )
    }
  }
  return cases
}

// ── CHINA — reusa lo exportado por card-template-fixtures.ts ──────────────

function chinaCase(
  label: string,
  snapshot: Record<string, unknown> | null,
  overrides: {
    exchangeMode?: ExchangeMode
    showBob?: boolean
    hideCurrency?: boolean
  } = {},
): LayoutCase {
  const params = {
    date: 'Sunday, June 07, 2026',
    title: 'MOTO ELECTRICA XYZ',
    asesor: 'Diego Blanco',
    snapshot,
    ...overrides,
  }
  return {
    label: `china: ${label}`,
    definition: CHINA_CARD_TEMPLATE_V1,
    context: asCardContext(buildChinaCardContext(params)),
  }
}

function chinaCases(): LayoutCase[] {
  const cases: LayoutCase[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        cases.push(
          chinaCase(
            `modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            CHINA_FULL_SNAPSHOT,
            { exchangeMode, showBob, hideCurrency },
          ),
        )
      }
    }
  }
  cases.push(
    chinaCase('sin grupo de póliza', { ...CHINA_FULL_SNAPSHOT, policy_usd: 0 }),
  )
  const preMigrationSnapshot = { ...CHINA_FULL_SNAPSHOT }
  delete preMigrationSnapshot.deconsolidation
  delete preMigrationSnapshot.land_transport
  cases.push(
    chinaCase(
      'snapshot sin deconsolidation/land_transport',
      preMigrationSnapshot,
    ),
  )
  cases.push(
    chinaCase(
      'todos los valores en 0',
      Object.fromEntries(Object.keys(CHINA_FULL_SNAPSHOT).map((k) => [k, 0])),
    ),
  )
  cases.push(chinaCase('china_snapshot = null', null))
  return cases
}

// ── OFICINA — mismos valores que officeFixture en card-template-fixtures.ts

interface OfficeParams {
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

function officeCase(
  label: string,
  overrides: Partial<OfficeParams> = {},
): LayoutCase {
  const params: OfficeParams = {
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
  return {
    label: `office: ${label}`,
    definition: OFFICE_CARD_TEMPLATE_V1,
    context: asCardContext(buildOfficeCardContext(params)),
  }
}

function officeCases(): LayoutCase[] {
  const cases: LayoutCase[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        cases.push(
          officeCase(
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
  cases.push(officeCase('con descuento', { discountUsd: 1500 }))
  return cases
}

// ── COMPRA DEALER USA — mismos valores que dealerFixture en card-template-fixtures.ts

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
  hybridExportRemoved: false,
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

function dealerCase(
  label: string,
  base: DealerCardParams,
  overrides: Partial<DealerCardParams> = {},
): LayoutCase {
  return {
    label: `dealer: ${label}`,
    definition: DEALER_CARD_TEMPLATE_V2,
    context: asCardContext(buildDealerCardContext({ ...base, ...overrides })),
  }
}

function dealerCases(): LayoutCase[] {
  const cases: LayoutCase[] = []
  for (const exchangeMode of MODES) {
    for (const showBob of BOOLS) {
      for (const hideCurrency of BOOLS) {
        cases.push(
          dealerCase(
            `20 pies modo=${exchangeMode} showBob=${showBob} hideCurrency=${hideCurrency}`,
            DEALER_20,
            { exchangeMode, showBob, hideCurrency },
          ),
        )
      }
    }
  }
  cases.push(dealerCase('40 pies', DEALER_40, { exchangeMode: 'blue' }))
  cases.push(
    dealerCase('20 pies sin export híbrido', DEALER_20, {
      exchangeMode: 'blue',
      hybridExportRemoved: true,
      hybridExportCost: 0,
    }),
  )
  cases.push(
    dealerCase('20 pies sin nacionalización', DEALER_20, {
      exchangeMode: 'blue',
      nationalization: 0,
    }),
  )
  // El título de la v2 vive en el banner de la segunda fila: vacío no la rompe
  // y uno larguísimo la hace crecer (wrap), no desborda la grilla.
  cases.push(
    dealerCase('título vacío', DEALER_20, { exchangeMode: 'blue', title: '' }),
  )
  cases.push(
    dealerCase('título muy largo', DEALER_20, {
      exchangeMode: 'blue',
      title: 'TOYOTA LAND CRUISER PRADO TXL 2.8 DIESEL AUTOMÁTICA 4X4 '.repeat(
        4,
      ),
    }),
  )
  return cases
}

function allCases(): LayoutCase[] {
  return [...usaCases(), ...chinaCases(), ...officeCases(), ...dealerCases()]
}

function renderHtml(
  definition: QuoteCardDefinition,
  context: CardContext,
): string {
  return renderToStaticMarkup(QuoteCard({ definition, context }))
}

function tableFromHtml(html: string): HTMLTableElement {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table) {
    throw new Error('El HTML renderizado no tiene <table>')
  }
  return table
}

describe('layoutOf: reconstrucción de la matriz de 82 casos del golden congelado', () => {
  const cases = allCases()

  it('reconstruye exactamente los 82 casos del golden', () => {
    expect(cases.length).toBe(82)
    expect(Object.keys(golden).length).toBe(82)
  })

  it.each(cases)(
    '$label: el HTML reconstruido es idéntico al de card-template-golden.json',
    (c) => {
      const goldenHtml = (golden as Record<string, string>)[c.label]
      expect(
        goldenHtml,
        `no encontré "${c.label}" en card-template-golden.json — la reconstrucción de la matriz en layout.test.ts se desalineó de card-template-fixtures.ts`,
      ).toBeDefined()
      expect(renderHtml(c.definition, c.context)).toBe(goldenHtml)
    },
  )
})

describe('layoutOf: cantidad de <tr>/<td> y colspan/rowspan igual a QuoteCard', () => {
  const cases = allCases()

  it.each(cases)('$label', (c) => {
    const html = renderHtml(c.definition, c.context)
    const table = tableFromHtml(html)
    const layout = layoutOf(c.definition, c.context)

    expect(layout.rows.length).toBe(table.rows.length)
    for (let r = 0; r < layout.rows.length; r++) {
      const domRow = table.rows[r]!
      const layoutRow = layout.rows[r]!
      expect(
        layoutRow.cells.length,
        `fila ${r} ("${layoutRow.address.kind}"): cantidad de <td> distinta`,
      ).toBe(domRow.cells.length)
      for (let ci = 0; ci < layoutRow.cells.length; ci++) {
        const domCell = domRow.cells[ci]!
        const layoutCell = layoutRow.cells[ci]!
        expect(layoutCell.colSpan, `fila ${r} celda ${ci}: colSpan`).toBe(
          domCell.colSpan,
        )
        expect(layoutCell.rowSpan ?? 1, `fila ${r} celda ${ci}: rowSpan`).toBe(
          domCell.rowSpan,
        )
      }
    }
  })
})

describe('layoutOf: fixtures propios de bordes que el golden no cubre', () => {
  const base = USA_CARD_TEMPLATE_V1
  const context = asCardContext(buildUsaCardContext(USA_BASE))

  it('span a una columna que ya no existe degrada a colSpan 1, como el renderer', () => {
    const definition: QuoteCardDefinition = {
      ...base,
      columns: base.columns.filter((c) => c.id !== 'exchange'),
    }
    const html = renderHtml(definition, context)
    const table = tableFromHtml(html)
    const layout = layoutOf(definition, context)
    expect(layout.rows.length).toBe(table.rows.length)
    for (let r = 0; r < layout.rows.length; r++) {
      expect(layout.rows[r]!.cells.length).toBe(table.rows[r]!.cells.length)
    }
  })

  it('un grupo sin filas visibles no aporta ninguna fila (como el renderer)', () => {
    // «segundo-pago» (grúa/hybrid-export/transporte/comisión/documentación):
    // las cinco filas se ocultan con sus reglas REALES del seed (sin
    // tocarlas) cuando el vehículo es `usa_chile` (sin documentación ni
    // export híbrido) y los tres montos van a 0.
    const emptiedContext = asCardContext(
      buildUsaCardContext({
        ...USA_BASE,
        vehicleType: 'usa_chile',
        crane: 0,
        transport: 0,
        commission: 0,
      }),
    )
    const html = renderHtml(base, emptiedContext)
    const table = tableFromHtml(html)
    const layout = layoutOf(base, emptiedContext)
    expect(layout.rows.length).toBe(table.rows.length)
    expect(
      layout.rows.some(
        (r) =>
          r.address.kind === 'item-row' && r.address.groupId === 'segundo-pago',
      ),
    ).toBe(false)
  })

  it('un kind de HideRule desconocido no revienta (el renderer tampoco oculta)', () => {
    // Una `HideRule` con un `kind` que el esquema no conoce (caso 3 de §10):
    // ni el renderer ni `shouldHideRow` la reconocen como "ocultar", así que
    // ninguno de los dos oculta la fila. `as unknown as HideRule[]` a
    // propósito: no hay forma tipada de pedir esto.
    const unknownHideWhen = [{ kind: 'always' }] as unknown as HideRule[]
    const definition: QuoteCardDefinition = {
      ...base,
      header: base.header.map((row, i) =>
        i === 0 ? { ...row, hideWhen: unknownHideWhen } : row,
      ),
    }
    const html = renderHtml(definition, context)
    const table = tableFromHtml(html)
    const layout = layoutOf(definition, context)
    expect(layout.rows.length).toBe(table.rows.length)
  })

  it('sobrecobertura (una fila que cubre más columnas que las que hay) coincide con el DOM', () => {
    // Dos celdas en la misma fila: la primera ya cubre las 6 columnas
    // (`['label','term']` = todo el ancho); la segunda sigue sumando — la
    // fila termina pidiendo más `<td>` de los que la tabla tiene columnas
    // (caso 2b de §10: "la tabla se ensancha"). `layoutOf` no arregla nada,
    // sólo tiene que ver lo mismo que ve el renderer.
    const style = Object.keys(base.styles)[0]!
    const definition: QuoteCardDefinition = {
      ...base,
      header: [
        {
          id: 'overcoverage',
          cells: [
            {
              span: ['label', 'term'],
              content: { kind: 'text', text: 'x' },
              style,
            },
            {
              span: ['label', 'label'],
              content: { kind: 'text', text: 'y' },
              style,
            },
          ],
        },
        ...base.header,
      ],
    }
    const html = renderHtml(definition, context)
    const table = tableFromHtml(html)
    const layout = layoutOf(definition, context)
    expect(layout.rows[0]!.cells.length).toBe(table.rows[0]!.cells.length)
    expect(layout.rows[0]!.cells[0]!.colSpan).toBe(
      table.rows[0]!.cells[0]!.colSpan,
    )
    expect(layout.rows[0]!.cells[1]!.colSpan).toBe(
      table.rows[0]!.cells[1]!.colSpan,
    )
  })
})

describe('matchLayoutToTable: el control en tiempo de ejecución', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  function realTable(): { table: HTMLTableElement; layout: CardLayout } {
    const context = asCardContext(buildUsaCardContext(USA_BASE))
    const html = renderHtml(USA_CARD_TEMPLATE_V1, context)
    return {
      table: tableFromHtml(html),
      layout: layoutOf(USA_CARD_TEMPLATE_V1, context),
    }
  }

  it('cuando layoutOf y el DOM coinciden, aparea cada <td> con su dirección', () => {
    const { table, layout } = realTable()
    const matched = matchLayoutToTable(layout, table)
    expect(matched).not.toBeNull()
    expect(matched).toHaveLength(layout.rows.length)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('se apaga y lo dice cuando falta una fila en layoutOf', () => {
    const { table, layout } = realTable()
    const discordant: CardLayout = { rows: layout.rows.slice(1) }

    const matched = matchLayoutToTable(discordant, table)

    expect(matched).toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]![0]).toMatch(/se apaga la capa de selección/)
  })

  it('se apaga y lo dice cuando a una fila le falta una celda', () => {
    const { table, layout } = realTable()
    const rowIndex = layout.rows.findIndex((r) => r.cells.length > 0)
    const discordant: CardLayout = {
      rows: layout.rows.map((row, i) =>
        i === rowIndex ? { ...row, cells: row.cells.slice(1) } : row,
      ),
    }

    const matched = matchLayoutToTable(discordant, table)

    expect(matched).toBeNull()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]![0]).toMatch(/se apaga la capa de selección/)
  })
})
