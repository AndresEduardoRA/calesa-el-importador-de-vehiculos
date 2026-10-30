import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import { officeDisplayRate } from '@/features/cotizaciones/office/lib/build-quote-office'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import { snapNum } from '@/features/cotizaciones/list/components/quote-item/utils'
import {
  storedDealerNationalization,
  storedDealerPolicyManual,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import { isImportSource } from '@/lib/import-source'
import type {
  AppraisalAmountLine,
  AppraisalAmounts,
  AppraisalAside,
  AppraisalTaxBase,
  AppraisalTramo,
  RateBasis,
  UsdBasis,
} from '@/features/share/lib/quote-appraisal-amounts'

/**
 * Construye la TABLA ÚNICA DE MONTOS del informe de avalúo (tipos en
 * `share/lib/quote-appraisal-amounts.ts`). Productor acá, definidor de tipo y
 * consumidor de render allá — mismo reparto que el par `quote-appraisal.ts`.
 *
 * Lo que esta derivación NO hace, a propósito:
 *
 * - **No suma las `sections` de `QuoteAppraisalData`.** Esas mezclan
 *   componentes con su propio subtotal (`CIF total`, `Total impuestos`,
 *   `Total póliza` son items de su sección), así que un `reduce` cuenta doble.
 * - **No trata el CIF como un tramo.** En `computeQuote` la cadena es
 *   `cif = fobBase + insurance + freight + fixedCosts` y `cif` solo alimenta
 *   los impuestos: `totalUsd = usdCosts + taxTotal + policy`. El flete, los
 *   gastos de puerto y garaje y la utilidad viven en `taxBase`, no en la
 *   barra. El prototipo del Informe de Avalúo los suma al
 *   total y por eso da $1.155 de más — ver docs/DECISIONES.md.
 * - **No recalcula el total.** Toma la columna guardada, que es lo que se le
 *   cotizó al cliente y lo que muestran la lista, la tarjeta y el drawer.
 */

// ── Aritmética en centavos ──────────────────────────────────────────────────

const CENTS = 100
const toCents = (n: number): number => Math.round(n * CENTS)
const fromCents = (c: number): number => c / CENTS

function indexOfLargest(values: readonly number[]): number {
  let best = -1
  let bestValue = Number.NEGATIVE_INFINITY
  values.forEach((v, i) => {
    if (v > bestValue) {
      bestValue = v
      best = i
    }
  })
  return best
}

/**
 * Porcentajes enteros que suman exactamente 100: se redondea cada uno y el
 * resto se carga al tramo mayor. Mismo algoritmo que el prototipo.
 */
function largestRemainderPercents(
  cents: readonly number[],
  totalCents: number,
): number[] {
  if (totalCents <= 0) {
    return cents.map(() => 0)
  }
  const raw = cents.map((c) => (c / totalCents) * 100)
  const out = raw.map((p) => Math.round(p))
  const largest = indexOfLargest(raw)
  if (largest >= 0) {
    const diff = 100 - out.reduce((acc, p) => acc + p, 0)
    out[largest] = (out[largest] ?? 0) + diff
  }
  return out
}

// ── Armado ──────────────────────────────────────────────────────────────────

interface DraftTramo {
  key: string
  label: string
  note: string
  rateBasis: RateBasis
  /** Monto en USD tal cual lo guarda el motor, antes de aplicar `usdBasis`. */
  nominalUsd: number
  items: AppraisalAmountLine[]
}

interface FinalizeInput {
  usdBasis: UsdBasis
  rates: { parallel: number; official: number }
  drafts: DraftTramo[]
  storedTotalUsd: number
  storedTotalBob: number
  taxBase: AppraisalTaxBase | null
  aside: AppraisalAside | null
}

function finalize(input: FinalizeInput): AppraisalAmounts {
  const { drafts, rates, usdBasis } = input
  const rateOf = (b: RateBasis): number =>
    b === 'official' ? rates.official : rates.parallel

  const totalUsdCents = toCents(input.storedTotalUsd)
  const totalBobCents = toCents(input.storedTotalBob)

  const usdCents: number[] = []
  const bobCents: number[] = []
  for (const d of drafts) {
    // La conversión mixta, declarada por tramo: `amountBob` es el monto al TC
    // que le corresponde a ese tramo, no al TC "de la cotización".
    const bob = d.nominalUsd * rateOf(d.rateBasis)
    const usd =
      usdBasis === 'nominal'
        ? d.nominalUsd
        : rates.parallel > 0
          ? bob / rates.parallel
          : 0
    usdCents.push(toCents(usd))
    bobCents.push(toCents(bob))
  }

  // El residuo de centavos lo absorbe el tramo mayor: nace de que el motor
  // redondea cada `computed_*` por separado, es proporcionalmente invisible
  // ahí, y así `Σ tramos === total` queda exacto en aritmética entera.
  const usdResidual = totalUsdCents - usdCents.reduce((a, c) => a + c, 0)
  const bobResidual = totalBobCents - bobCents.reduce((a, c) => a + c, 0)
  const largest = indexOfLargest(usdCents)
  if (largest >= 0) {
    usdCents[largest] = (usdCents[largest] ?? 0) + usdResidual
    bobCents[largest] = (bobCents[largest] ?? 0) + bobResidual
  }

  const percents = largestRemainderPercents(usdCents, totalUsdCents)

  const tramos: AppraisalTramo[] = drafts.map((d, i) => {
    const c = usdCents[i] ?? 0
    return {
      key: d.key,
      label: d.label,
      note: d.note,
      rateBasis: d.rateBasis,
      amountUsd: fromCents(c),
      amountBob: fromCents(bobCents[i] ?? 0),
      percent: percents[i] ?? 0,
      // El ancho sale del MISMO monto que el porcentaje, no de una lista aparte.
      width:
        totalUsdCents > 0 ? `${((c / totalUsdCents) * 100).toFixed(2)}%` : '0%',
      items: d.items,
    }
  })

  return {
    usdBasis,
    rates,
    tramos,
    totalUsd: fromCents(totalUsdCents),
    totalBob: fromCents(totalBobCents),
    residualUsd: fromCents(usdResidual),
    residualBob: fromCents(bobResidual),
    taxBase: input.taxBase,
    aside: input.aside,
  }
}

function pctLabel(n: number): string {
  return n === 0
    ? '—'
    : `${(n * 100).toLocaleString('es-BO', { maximumFractionDigits: 2 })}%`
}

/**
 * `snapNum` devuelve `0` (nunca `undefined`) cuando la clave falta, así que un
 * `?? fallback` sobre él es código muerto. Para los TC, que nunca son 0 en una
 * cotización válida, `0` es la señal de "no está en el snapshot".
 */
function snapRate(
  snap: Record<string, unknown> | null,
  key: string,
  fallback: number,
): number {
  const v = snapNum(snap, key)
  return v > 0 ? v : fallback
}

export interface BuildAmountsOpts {
  /** Solo lo usa Oficina: ahí el TC lo elige el selector (`officeDisplayRate`). */
  exchangeMode: ExchangeMode
}

// ── USA ─────────────────────────────────────────────────────────────────────

/** USA / moto / híbrido / USA→Chile — cuatro tramos, desde `constants_snapshot`. */
function buildUsaAmounts(
  quote: QuoteDetail,
  _opts: BuildAmountsOpts,
): AppraisalAmounts {
  const snap = quote.constants_snapshot
  const fees = quote.computed_fees ?? 0
  const transferUsa = quote.computed_transfer_usa ?? 0
  const specialUsa =
    quote.special_usa_account_enabled === true
      ? (quote.special_usa_account ?? 0)
      : 0

  const usaItems: AppraisalAmountLine[] = [
    { label: 'Fees / tarifa de subasta', amountUsd: fees },
    { label: 'Transferencia a USA', amountUsd: transferUsa },
    { label: 'Grúa', amountUsd: quote.crane },
    { label: 'Transporte', amountUsd: quote.transport },
    { label: 'Comisión', amountUsd: quote.commission },
    { label: 'Documentación', amountUsd: quote.documentation },
  ]
  if (quote.hybrid_export_cost > 0) {
    usaItems.push({
      label: 'Costo exportación híbrido',
      amountUsd: quote.hybrid_export_cost,
    })
  }
  if (specialUsa > 0) {
    usaItems.push({ label: 'Cuenta especial USA', amountUsd: specialUsa })
  }

  const drafts: DraftTramo[] = [
    {
      key: 'compra',
      label: 'Compra en subasta',
      note: 'precio de remate',
      rateBasis: 'parallel',
      nominalUsd: quote.auction,
      items: [
        { label: 'Precio de remate', amountUsd: quote.auction },
        {
          label: 'Valor de tabla (FOB / MSRP)',
          amountUsd: quote.fob_or_msrp,
          informational: true,
        },
      ],
    },
    {
      key: 'usa',
      label: 'Cargos y traslado en USA',
      note: 'fees, transferencia, grúa, transporte',
      rateBasis: 'parallel',
      nominalUsd: usaItems.reduce((acc, i) => acc + i.amountUsd, 0),
      items: usaItems,
    },
    {
      key: 'impuestos',
      label: 'Impuestos de importación',
      note: 'GA, IVA e ICE sobre el CIF',
      rateBasis: 'official',
      nominalUsd: quote.computed_tax_total ?? 0,
      items: [
        {
          label: 'Gravamen arancelario',
          amountUsd: quote.computed_tax_ga ?? 0,
          hint: pctLabel(snapNum(snap, 'ga_percent')),
        },
        {
          label: 'IVA',
          amountUsd: quote.computed_tax_iva ?? 0,
          hint: pctLabel(snapNum(snap, 'iva_percent')),
        },
        {
          label: 'ICE',
          amountUsd: quote.computed_tax_ice ?? 0,
          hint: pctLabel(snapNum(snap, 'ice_percent')),
        },
      ],
    },
    {
      key: 'poliza',
      label: 'Póliza y despacho',
      note: 'agencia, almacenaje, facturas',
      rateBasis: 'official',
      nominalUsd: quote.computed_policy ?? 0,
      items: [
        {
          label: 'Factura de garaje',
          amountUsd: snapNum(snap, 'policy_garage_invoice'),
        },
        { label: 'Agencia', amountUsd: snapNum(snap, 'policy_agencia') },
        { label: 'Gas y SAO', amountUsd: snapNum(snap, 'policy_gas_and_sao') },
        {
          label: 'Factura de venta',
          amountUsd: snapNum(snap, 'policy_sales_invoice'),
        },
        { label: 'Almacenaje', amountUsd: snapNum(snap, 'policy_storage') },
      ],
    },
  ]

  // La base imponible, con su composición. NO es un tramo: `cif` no entra a
  // `totalUsd`, solo produce los impuestos.
  const fobRaw = quote.fob_or_msrp > 0 ? quote.fob_or_msrp : quote.auction
  const fobBase = fobRaw * snapNum(snap, 'gasoline_dp_factor')
  const taxBase: AppraisalTaxBase = {
    label: 'Base imponible (CIF)',
    amountUsd: quote.computed_cif ?? 0,
    note: 'El IVA y el ICE se calculan sobre el CIF más el GA, no sobre el CIF solo.',
    parts: [
      { label: 'Valor de tabla ajustado', amountUsd: fobBase },
      {
        label: 'Seguro',
        amountUsd: fobBase * snapNum(snap, 'sure_percent'),
        hint: pctLabel(snapNum(snap, 'sure_percent')),
      },
      { label: 'Flete marítimo', amountUsd: snapNum(snap, 'flete') },
      { label: 'Gastos de puerto', amountUsd: snapNum(snap, 'gto_pto') },
      { label: 'Gastos de garaje', amountUsd: snapNum(snap, 'gto_garage') },
      { label: 'Utilidad', amountUsd: snapNum(snap, 'utility') },
    ],
  }

  const guarantee = quote.participation_guarantee ?? 0
  const aside: AppraisalAside | null =
    quote.show_participation_guarantee && guarantee > 0
      ? {
          kind: 'aside',
          label: 'Garantía de participación',
          caption: 'Se deposita para pujar y se recupera. No suma al total.',
          asideUsd: guarantee,
        }
      : null

  return finalize({
    usdBasis: 'nominal',
    rates: { parallel: quote.blue_dollar, official: quote.official_dollar },
    drafts,
    storedTotalUsd: quote.computed_total_usd ?? 0,
    storedTotalBob: quote.computed_total_bob ?? 0,
    taxBase,
    aside,
  })
}

// ── China ───────────────────────────────────────────────────────────────────

/**
 * China — tres tramos, desde `china_snapshot`.
 *
 * Impuestos y póliza vienen **fusionados** en `policy_usd`: el snapshot no
 * guarda el desglose, así que no se pueden separar en dos tramos.
 *
 * `usdBasis` depende del modo, y es la única derivación de esta tabla que lo
 * hace (USA y Oficina son siempre `'nominal'` sin mirar `exchangeMode`,
 * porque para esos dos orígenes el nominal YA ES el total oficial — no hay
 * una segunda lectura en dólares que el modo pueda activar).
 *
 * China sí tiene dos lecturas genuinamente distintas: el motor no arma el
 * total en dólares sumando (calcula `total_bob` y después `total_usd =
 * total_bob / paralelo` — con los montos nominales la columna USD no sumaría
 * el total guardado), pero `chinaNominalTotalUsd` sí puede sumarlos porque
 * tiene los ocho componentes del snapshot. En modo `'official'` la tabla
 * tiene que mostrar ESE número (para que el informe no diga "Oficial" y
 * pinte el paralelo, el bug que motivó este cambio), así que ahí `usdBasis`
 * pasa a `'nominal'` y los tramos usan el monto crudo en vez de reexpresarlo
 * al paralelo. `'blue'`/`'unified'`/`'both'` no lo activan: mismo criterio
 * que el resto de la app para un total "primario" (`resolvePrimaryPrice` en
 * `quote-card-vm.ts`, `buildChinaExportData` con su `showOfficial = mode ===
 * 'official'`) — `'both'` muestra el oficial como un segundo número aparte
 * (`totalUsdOfficial`), no como el total de ESTA barra.
 */
function buildChinaAmounts(
  quote: QuoteDetail,
  opts: BuildAmountsOpts,
): AppraisalAmounts {
  const cs = quote.china_snapshot
  const constantsUsed =
    (cs?.['constants_used'] as Record<string, unknown> | undefined) ?? null

  const originItems: AppraisalAmountLine[] = [
    {
      label: 'Documentos de exportación',
      amountUsd: snapNum(cs, 'export_docs'),
    },
    { label: 'Transferencia a China', amountUsd: snapNum(cs, 'transfer') },
    { label: 'Grúa', amountUsd: snapNum(cs, 'crane') },
    { label: 'Transporte', amountUsd: snapNum(cs, 'transport') },
    {
      label: 'Comisión logística',
      amountUsd: snapNum(cs, 'logistics_commission'),
    },
    { label: 'Documentos de ingreso', amountUsd: snapNum(cs, 'entry_docs') },
  ]

  const gaPct = pctLabel(snapNum(constantsUsed, 'quote_china_ga_percent'))
  const ivaPct = pctLabel(snapNum(constantsUsed, 'quote_china_iva_percent'))
  const icePct = pctLabel(snapNum(constantsUsed, 'quote_china_ice_percent'))

  const drafts: DraftTramo[] = [
    {
      key: 'compra',
      label: 'Compra en China',
      note: 'precio de compra',
      rateBasis: 'parallel',
      nominalUsd: snapNum(cs, 'purchase_china'),
      items: [
        { label: 'Compra en China', amountUsd: snapNum(cs, 'purchase_china') },
      ],
    },
    {
      key: 'origen',
      label: 'Gastos de origen y logística',
      note: 'documentos, transferencia, grúa, transporte',
      rateBasis: 'parallel',
      nominalUsd: originItems.reduce((acc, i) => acc + i.amountUsd, 0),
      items: originItems,
    },
    {
      key: 'poliza',
      label: 'Nacionalización',
      note: 'impuestos y despacho, en un solo número',
      rateBasis: 'official',
      nominalUsd: snapNum(cs, 'policy_usd'),
      items: [
        {
          label: 'GA + IVA + ICE + despacho',
          amountUsd: snapNum(cs, 'policy_usd'),
          hint: `GA ${gaPct} · IVA ${ivaPct} · ICE ${icePct}`,
        },
      ],
    },
  ]

  const isOfficialBasis = opts.exchangeMode === 'official'

  return finalize({
    usdBasis: isOfficialBasis ? 'nominal' : 'parallel-equivalent',
    rates: {
      parallel: snapRate(cs, 'tc_paralelo', quote.blue_dollar),
      official: snapRate(cs, 'tc_oficial', quote.official_dollar),
    },
    drafts,
    storedTotalUsd: isOfficialBasis
      ? chinaNominalTotalUsd(cs)
      : snapNum(cs, 'total_usd') > 0
        ? snapNum(cs, 'total_usd')
        : (quote.computed_total_usd ?? 0),
    storedTotalBob:
      snapNum(cs, 'total_bob') > 0
        ? snapNum(cs, 'total_bob')
        : (quote.computed_total_bob ?? 0),
    taxBase: null,
    aside: null,
  })
}

// ── Oficina ─────────────────────────────────────────────────────────────────

/**
 * Oficina — un solo tramo: no hay importación que desglosar, solo el precio
 * acordado y la rebaja. Tampoco hay conversión mixta: el TC lo elige el
 * selector, igual que en la tarjeta de exportación (ver `officeDisplayRate`).
 */
function buildOfficeAmounts(
  quote: QuoteDetail,
  opts: BuildAmountsOpts,
): AppraisalAmounts {
  const totalUsd = quote.computed_total_usd ?? 0
  const discount = quote.discount_usd ?? 0
  const rateBasis: RateBasis = rateForMode(
    opts.exchangeMode,
    {
      official: quote.official_dollar,
      parallel: quote.blue_dollar,
    },
    FALLBACK_QUOTE_EXCHANGE_LABELS,
  ).basis

  const items: AppraisalAmountLine[] = [
    { label: 'Precio acordado', amountUsd: quote.fob_or_msrp },
  ]
  if (discount > 0) {
    items.push({ label: 'Descuento', amountUsd: -discount })
  }

  const rate = officeDisplayRate(opts.exchangeMode, {
    blue_dollar: quote.blue_dollar,
    official_dollar: quote.official_dollar,
  })

  return finalize({
    usdBasis: 'nominal',
    rates: { parallel: quote.blue_dollar, official: quote.official_dollar },
    drafts: [
      {
        key: 'venta',
        label: 'Venta en oficina',
        note: 'precio acordado',
        rateBasis,
        nominalUsd: totalUsd,
        items,
      },
    ],
    storedTotalUsd: totalUsd,
    storedTotalBob: totalUsd * rate,
    taxBase: null,
    aside: null,
  })
}

// ── Compra directa USA ──────────────────────────────────────────────────────

/**
 * Compra directa USA — tres tramos, como China: el precio del dealer y el resto
 * del lado Estados Unidos al paralelo, y la nacionalización al oficial.
 *
 * La nacionalización se explica según de dónde salió: por fórmula se abre en
 * impuestos (GA, IVA, ICE) y despacho, y la base imponible (CIF) se ve aparte,
 * como en USA; si la póliza se fijó a mano (`policy_manual`) es UN solo número
 * y no hay base ni impuestos que mostrar —las columnas de impuestos están en
 * `NULL`—, y el informe lo dice.
 */
function buildDealerAmounts(
  quote: QuoteDetail,
  opts: BuildAmountsOpts,
): AppraisalAmounts {
  const snap = quote.constants_snapshot
  const nationalization = storedDealerNationalization(quote)
  const manual = storedDealerPolicyManual(quote)

  const originItems: AppraisalAmountLine[] = [
    { label: 'Fee / tax del dealer', amountUsd: quote.computed_fees ?? 0 },
    { label: 'Transferencia', amountUsd: quote.computed_transfer_usa ?? 0 },
    { label: 'Grúa', amountUsd: quote.crane },
    { label: 'Transporte', amountUsd: quote.transport },
    ...(quote.hybrid_export_cost > 0
      ? [
          {
            label: 'Export híbrido / eléctrico',
            amountUsd: quote.hybrid_export_cost,
          },
        ]
      : []),
    { label: 'Comisión', amountUsd: quote.commission },
    { label: 'Documentación', amountUsd: quote.documentation },
  ]

  const nationalizationItems: AppraisalAmountLine[] = manual
    ? [
        {
          label: 'Nacionalización (póliza manual)',
          amountUsd: nationalization,
          hint: 'fijada a mano',
        },
      ]
    : [
        {
          label: 'Gravamen arancelario',
          amountUsd: quote.computed_tax_ga ?? 0,
          hint: pctLabel(snapNum(snap, 'ga_percent')),
        },
        {
          label: 'IVA',
          amountUsd: quote.computed_tax_iva ?? 0,
          hint: pctLabel(snapNum(snap, 'iva_percent')),
        },
        {
          label: 'ICE',
          amountUsd: quote.computed_tax_ice ?? 0,
          hint: pctLabel(snapNum(snap, 'ice_percent')),
        },
        {
          label: 'Factura de garaje',
          amountUsd: snapNum(snap, 'policy_garage_invoice'),
        },
        { label: 'Agencia', amountUsd: snapNum(snap, 'policy_agencia') },
        { label: 'Gas y SAO', amountUsd: snapNum(snap, 'policy_gas_and_sao') },
        {
          label: 'Factura de venta',
          amountUsd: snapNum(snap, 'policy_sales_invoice'),
        },
        { label: 'Almacenaje', amountUsd: snapNum(snap, 'policy_storage') },
      ]

  const drafts: DraftTramo[] = [
    {
      key: 'compra',
      label: 'Precio del dealer',
      note: 'compra directa',
      rateBasis: 'parallel',
      nominalUsd: quote.auction,
      items: [
        { label: 'Precio del dealer', amountUsd: quote.auction },
        ...(quote.fob_or_msrp > 0
          ? [
              {
                label: 'Valor de tabla (base de la póliza)',
                amountUsd: quote.fob_or_msrp,
                informational: true,
              },
            ]
          : []),
      ],
    },
    {
      key: 'origen',
      label: 'Lado Estados Unidos',
      note: 'fee, transferencia, grúa, transporte y fijos',
      rateBasis: 'parallel',
      nominalUsd: originItems.reduce((acc, i) => acc + i.amountUsd, 0),
      items: originItems,
    },
    {
      key: 'poliza',
      label: 'Nacionalización',
      note: manual
        ? 'póliza fijada a mano, en un solo número'
        : 'impuestos y despacho',
      rateBasis: 'official',
      nominalUsd: nationalization,
      items: nationalizationItems,
    },
  ]

  // La base imponible sólo existe si la póliza salió de la fórmula; con la
  // manual no se calculó ningún CIF (`computed_cif` es NULL).
  const fobRaw = quote.fob_or_msrp > 0 ? quote.fob_or_msrp : quote.auction
  const fobBase = fobRaw * snapNum(snap, 'gasoline_dp_factor')
  const taxBase: AppraisalTaxBase | null = manual
    ? null
    : {
        label: 'Base imponible (CIF)',
        amountUsd: quote.computed_cif ?? 0,
        note: 'El IVA y el ICE se calculan sobre el CIF más el GA, no sobre el CIF solo.',
        parts: [
          { label: 'Valor de tabla ajustado', amountUsd: fobBase },
          {
            label: 'Seguro',
            amountUsd: fobBase * snapNum(snap, 'sure_percent'),
            hint: pctLabel(snapNum(snap, 'sure_percent')),
          },
          { label: 'Flete marítimo', amountUsd: snapNum(snap, 'flete') },
          { label: 'Gastos de puerto', amountUsd: snapNum(snap, 'gto_pto') },
          {
            label: 'Gastos de garaje',
            amountUsd: snapNum(snap, 'gto_garage'),
          },
          { label: 'Utilidad', amountUsd: snapNum(snap, 'utility') },
        ],
      }

  const isOfficialBasis = opts.exchangeMode === 'official'
  return finalize({
    usdBasis: isOfficialBasis ? 'nominal' : 'parallel-equivalent',
    rates: { parallel: quote.blue_dollar, official: quote.official_dollar },
    drafts,
    storedTotalUsd: isOfficialBasis
      ? (quote.computed_total_usd ?? 0)
      : (quote.computed_total_usd_blue ?? 0),
    storedTotalBob: quote.computed_total_bob ?? 0,
    taxBase,
    aside: null,
  })
}

// ── Despacho ────────────────────────────────────────────────────────────────

/** Elige el armador según el origen, igual que los builders de `quote-appraisal.ts`. */
export function buildAppraisalAmounts(
  quote: QuoteDetail,
  opts: BuildAmountsOpts,
): AppraisalAmounts {
  const source = isImportSource(quote.import_source)
    ? quote.import_source
    : 'usa'
  switch (source) {
    case 'china':
      return buildChinaAmounts(quote, opts)
    case 'office':
      return buildOfficeAmounts(quote, opts)
    case 'dealer':
      return buildDealerAmounts(quote, opts)
    case 'usa':
      return buildUsaAmounts(quote, opts)
  }
}
