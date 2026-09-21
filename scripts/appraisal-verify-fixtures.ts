// Fixtures de `verify-appraisal-report.ts`. Compartido por dos consumidores:
// el script (Node, via jiti) que decide qué orígenes/páginas iterar, y el
// bundle de navegador (`appraisal-verify-entry.tsx`, empaquetado con esbuild)
// que efectivamente renderiza `AppraisalSummaryPage`/`AppraisalDetailPage`
// con estos datos.
//
// No sale de `computeQuote`: a diferencia de `quote-appraisal-amounts.test.ts`
// (que sí corre el motor real para probar la DERIVACIÓN de montos), acá el
// objetivo es la MEDICIÓN VISUAL — layout, tipografía, contraste — así que
// alcanza con una `AppraisalAmounts` internamente consistente a mano. Los tres
// orígenes cubren sus formas reales (USA: 4 tramos + taxBase + aside; China: 3
// tramos, sin taxBase; Oficina: 1 tramo, sin página 2) y USA incluye a
// propósito un tramo de 1% para ejercitar `MIN_SEGMENT_WIDTH_PX`.

import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import type { AppraisalAmounts } from '@/features/share/lib/quote-appraisal-amounts'

const RATES = { parallel: 10.0, official: 6.97, customs: 7.2 }

const usaAmounts: AppraisalAmounts = {
  usdBasis: 'nominal',
  rates: RATES,
  totalUsd: 19920,
  totalBob: 196430,
  residualUsd: 0,
  residualBob: 0,
  taxBase: {
    label: 'Base imponible (CIF)',
    amountUsd: 15000,
    note: 'El CIF no se cobra directamente: solo alimenta el cálculo de impuestos.',
    parts: [
      { label: 'Valor de tabla (FOB/MSRP)', amountUsd: 12000 },
      { label: 'Flete y seguro', amountUsd: 3000 },
    ],
  },
  aside: {
    kind: 'aside',
    label: 'Garantía de participación',
    caption: 'Se cobra aparte; no forma parte del total.',
    asideUsd: 500,
  },
  tramos: [
    {
      key: 'compra',
      label: 'Compra en subasta',
      note: 'Remate + valor de tabla',
      rateBasis: 'parallel',
      amountUsd: 9200,
      amountBob: 92000,
      percent: 46,
      width: '46.00%',
      items: [
        { label: 'Remate', amountUsd: 7500 },
        {
          label: 'Valor de tabla (FOB/MSRP)',
          amountUsd: 12000,
          informational: true,
        },
        { label: 'Comisión', amountUsd: 1700 },
      ],
    },
    {
      key: 'usa',
      label: 'Cargos y traslado en USA',
      note: 'Grúa, transporte, documentación',
      rateBasis: 'parallel',
      amountUsd: 6600,
      amountBob: 66000,
      percent: 33,
      width: '33.00%',
      items: [
        { label: 'Grúa', amountUsd: 2200 },
        { label: 'Transporte', amountUsd: 3400 },
        { label: 'Documentación', amountUsd: 1000 },
      ],
    },
    {
      key: 'impuestos',
      label: 'Impuestos de importación',
      note: 'GA + IVA + ICE sobre el CIF',
      rateBasis: 'official',
      amountUsd: 4100,
      amountBob: 40970,
      percent: 21,
      width: '20.58%',
      items: [
        { label: 'GA', amountUsd: 2000 },
        { label: 'IVA', amountUsd: 1600 },
        { label: 'ICE', amountUsd: 500 },
      ],
    },
    {
      key: 'otros',
      label: 'Otros cargos menores',
      // A propósito MUY por debajo de `MIN_SEGMENT_WIDTH_PX` en proporción
      // natural (0.10% de ~718px de track ≈ 0.7px): sin el piso + el
      // `flex-shrink` de sus hermanos, este segmento desaparecería visualmente
      // y/o rompería la suma. Es el caso que motiva la medición.
      note: 'Tramo diminuto — piso visual',
      rateBasis: 'official',
      amountUsd: 20,
      amountBob: 194,
      percent: 0,
      width: '0.10%',
      items: [{ label: 'Trámites varios', amountUsd: 20 }],
    },
  ],
}

const chinaAmounts: AppraisalAmounts = {
  usdBasis: 'parallel-equivalent',
  rates: RATES,
  totalUsd: 15000,
  totalBob: 150000,
  residualUsd: 0,
  residualBob: 0,
  taxBase: null,
  aside: null,
  tramos: [
    {
      key: 'compra',
      label: 'Compra en China',
      note: 'Precio de fábrica',
      rateBasis: 'parallel',
      amountUsd: 9000,
      amountBob: 90000,
      percent: 60,
      width: '60.00%',
      items: [{ label: 'Precio FOB', amountUsd: 9000 }],
    },
    {
      key: 'origen',
      label: 'Gastos de origen y logística',
      note: 'Flete marítimo + naviera',
      rateBasis: 'parallel',
      amountUsd: 5850,
      amountBob: 58500,
      percent: 39,
      width: '39.00%',
      items: [
        { label: 'Flete marítimo', amountUsd: 4200 },
        { label: 'Gastos portuarios', amountUsd: 1650 },
      ],
    },
    {
      key: 'nacionalizacion',
      label: 'Nacionalización',
      note: 'Impuestos + póliza combinados',
      rateBasis: 'official',
      amountUsd: 150,
      amountBob: 1500,
      percent: 1,
      width: '1.00%',
      items: [{ label: 'Póliza y despacho', amountUsd: 150 }],
    },
  ],
}

const oficinaAmounts: AppraisalAmounts = {
  usdBasis: 'nominal',
  rates: RATES,
  totalUsd: 8000,
  totalBob: 80000,
  residualUsd: 0,
  residualBob: 0,
  taxBase: null,
  aside: null,
  tramos: [
    {
      key: 'venta',
      label: 'Venta en oficina',
      note: 'Precio acordado − descuento',
      rateBasis: 'parallel',
      amountUsd: 8000,
      amountBob: 80000,
      percent: 100,
      width: '100.00%',
      items: [
        { label: 'Precio acordado', amountUsd: 8500 },
        { label: 'Descuento', amountUsd: -500 },
      ],
    },
  ],
}

function baseData(
  overrides: Partial<QuoteAppraisalData> & { amounts: AppraisalAmounts },
): QuoteAppraisalData {
  return {
    quoteId: '00000000-0000-4000-8000-000000000000',
    title: 'Toyota Land Cruiser Prado 2019',
    vehicleTypeLabel: 'Camioneta / SUV',
    kindLabel: 'Importación',
    statusLabel: 'Cerrada',
    statusClass: 'badge-pine',
    createdAtLabel: '1 de septiembre de 2026',
    generatedAtLabel: '5 de septiembre de 2026',
    asesor: 'Carlos Mendoza',
    logoUrl: null,
    vehicle: {
      name: 'Toyota Land Cruiser Prado',
      year: 2019,
      lot: '54782110',
      vin: '1HGCM82633A123456',
      imageUrl: null,
      color: 'Blanco',
      mileage: 62000,
      transmission: 'Automática',
      engineType: 'Gasolina',
      cylinders: '6',
      drivetrain: '4x4',
      fuelType: 'Gasolina',
      primaryDamage: 'Frontal',
      secondaryDamage: null,
      hasKey: true,
      runAndDrive: true,
      titleCode: 'Clean',
      auctionDate: '2026-08-20',
      auctionEndAt: null,
      yardTimeZone: 'America/Los_Angeles',
      sourceUrl: null,
    },
    leadName: 'Roberto Salinas',
    officialDollar: RATES.official,
    blueDollar: RATES.parallel,
    customsDollar: RATES.customs,
    unifiedDollar: null,
    exchangeMode: 'both',
    sections: [],
    totalUsdBlue: overrides.amounts.totalUsd,
    totalUsdOfficial: null,
    totalUsdCustoms: overrides.amounts.totalUsd,
    totalBob: overrides.amounts.totalBob,
    totalBobOfficial: null,
    showBob: true,
    participationGuarantee: 0,
    showParticipationGuarantee: false,
    attachments: [],
    reportsCount: 0,
    reportReason: null,
    reportedAtLabel: null,
    ...overrides,
  }
}

export const APPRAISAL_FIXTURES = {
  usa: baseData({ amounts: usaAmounts }),
  china: baseData({
    amounts: chinaAmounts,
    title: 'BYD Song Plus 2023',
    vehicleTypeLabel: 'Camioneta / SUV',
    vehicle: null,
    totalUsdOfficial: null,
  }),
  oficina: baseData({
    amounts: oficinaAmounts,
    title: 'Suzuki Vitara 2021 (stock oficina)',
    kindLabel: 'Venta en plaza',
  }),
} satisfies Record<'usa' | 'china' | 'oficina', QuoteAppraisalData>

export type AppraisalOrigin = keyof typeof APPRAISAL_FIXTURES
export const APPRAISAL_ORIGINS = Object.keys(
  APPRAISAL_FIXTURES,
) as AppraisalOrigin[]

export function hasDetailPage(origin: AppraisalOrigin): boolean {
  return APPRAISAL_FIXTURES[origin].amounts.tramos.length > 1
}
