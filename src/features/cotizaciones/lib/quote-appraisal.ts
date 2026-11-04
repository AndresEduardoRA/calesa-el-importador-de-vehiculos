import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import {
  officeDisplayBob,
  officeDisplayRate,
} from '@/features/cotizaciones/office/lib/build-quote-office'
import {
  snapNum,
  snapStr,
} from '@/features/cotizaciones/list/components/quote-item/utils'
import {
  STATUS_CLASS,
  STATUS_LABEL,
  KIND_LABEL,
  VEHICLE_TYPE_LABELS,
} from '@/features/cotizaciones/constants'
import type {
  AppraisalSection,
  QuoteAppraisalAttachment,
  QuoteAppraisalData,
  QuoteAppraisalVehicle,
} from '@/features/share/lib/quote-appraisal'
import { buildAppraisalAmounts } from './quote-appraisal-amounts'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import { isImportSource } from '@/lib/import-source'
import {
  storedDealerNationalization,
  storedDealerPolicyManual,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'

// `QuoteDetail` vive en `types.ts` (junto a `QuoteWithLinks`, del que es
// superset); se re-exporta aquí porque los builders son su consumidor principal.
export type { QuoteDetail }

function fmtDateEs(iso: string): string {
  return new Date(iso).toLocaleDateString('es-BO', {
    timeZone: 'America/La_Paz',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function pctLabel(n: number | undefined): string {
  return n == null
    ? '—'
    : `${(n * 100).toLocaleString('es-BO', { maximumFractionDigits: 2 })}%`
}

function buildVehicle(quote: QuoteDetail): QuoteAppraisalVehicle | null {
  const v = quote.vehicle
  if (!v) {
    return null
  }
  return {
    name: v.name,
    year: v.year,
    lot: v.lot,
    vin: v.vin ?? null,
    imageUrl: v.image_url,
    color: v.color ?? null,
    mileage: v.mileage ?? null,
    transmission: v.transmission ?? null,
    engineType: v.engine_type ?? null,
    cylinders: v.cylinders ?? null,
    drivetrain: v.drivetrain ?? null,
    fuelType: v.fuel_type ?? null,
    primaryDamage: v.primary_damage ?? null,
    secondaryDamage: v.secondary_damage ?? null,
    hasKey: v.has_key ?? null,
    runAndDrive: v.run_and_drive ?? null,
    titleCode: v.title_code ?? null,
    auctionDate: v.auction_date ?? null,
    auctionEndAt: v.auction_end_at ?? null,
    yardTimeZone: v.yard_time_zone ?? null,
    sourceUrl: v.source_url ?? null,
  }
}

export interface AppraisalBuildOpts {
  exchangeMode: ExchangeMode
  showBob: boolean
  logoUrl?: string | null | undefined
  attachments: QuoteAppraisalAttachment[]
}
type BuildOpts = AppraisalBuildOpts

/** Cotización USA / moto / híbrido / USA→Chile — desde `constants_snapshot`. */
export function buildAppraisalData(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  const snap = quote.constants_snapshot
  const vehicleType = snapStr(snap, 'vehicle_type')

  const sections: AppraisalSection[] = [
    {
      title: 'Datos de compra',
      items: [
        { label: 'Remate / precio', value: quote.auction },
        { label: 'Valor tabla (FOB/MSRP)', value: quote.fob_or_msrp },
        { label: 'Grúa', value: quote.crane },
        { label: 'Transporte', value: quote.transport },
        { label: 'Comisión', value: quote.commission },
        { label: 'Documentación', value: quote.documentation },
        ...(quote.hybrid_export_cost > 0
          ? [
              {
                label: 'Costo exportación híbrido',
                value: quote.hybrid_export_cost,
              },
            ]
          : []),
        ...(quote.special_usa_account_enabled === true &&
        (quote.special_usa_account ?? 0) > 0
          ? [
              {
                label: 'Cuenta especial USA',
                value: quote.special_usa_account!,
              },
            ]
          : []),
      ],
    },
    {
      title: 'Cargos USA',
      items: [
        { label: 'Fees / tarifa subasta', value: quote.computed_fees ?? 0 },
        { label: 'Transferencia USA', value: quote.computed_transfer_usa ?? 0 },
      ],
    },
    {
      title: 'CIF (base imponible)',
      items: [
        { label: 'Flete marítimo', value: snapNum(snap, 'flete') ?? 0 },
        { label: 'Gastos puerto', value: snapNum(snap, 'gto_pto') ?? 0 },
        { label: 'Gastos garaje', value: snapNum(snap, 'gto_garage') ?? 0 },
        { label: 'Utilidad', value: snapNum(snap, 'utility') ?? 0 },
        { label: 'CIF total', value: quote.computed_cif ?? 0 },
      ],
    },
    {
      title: 'Impuestos de importación',
      items: [
        {
          label: 'GA',
          value: quote.computed_tax_ga ?? 0,
          hint: pctLabel(snapNum(snap, 'ga_percent')),
        },
        {
          label: 'IVA',
          value: quote.computed_tax_iva ?? 0,
          hint: pctLabel(snapNum(snap, 'iva_percent')),
        },
        {
          label: 'ICE',
          value: quote.computed_tax_ice ?? 0,
          hint: pctLabel(snapNum(snap, 'ice_percent')),
        },
        { label: 'Total impuestos', value: quote.computed_tax_total ?? 0 },
      ],
    },
    {
      title: 'Póliza / despacho',
      items: [
        {
          label: 'Factura garaje',
          value: snapNum(snap, 'policy_garage_invoice') ?? 0,
        },
        { label: 'Agencia', value: snapNum(snap, 'policy_agencia') ?? 0 },
        { label: 'Gas y SAO', value: snapNum(snap, 'policy_gas_and_sao') ?? 0 },
        {
          label: 'Factura venta',
          value: snapNum(snap, 'policy_sales_invoice') ?? 0,
        },
        { label: 'Almacenaje', value: snapNum(snap, 'policy_storage') ?? 0 },
        { label: 'Total póliza', value: quote.computed_policy ?? 0 },
      ],
    },
  ]

  return {
    quoteId: quote.id,
    title: (quote.title ?? quote.vehicle?.name ?? 'Cotización').toUpperCase(),
    vehicleTypeLabel: vehicleType
      ? (VEHICLE_TYPE_LABELS[vehicleType] ?? vehicleType)
      : null,
    kindLabel: KIND_LABEL[quote.kind] ?? quote.kind,
    statusLabel: STATUS_LABEL[quote.status] ?? quote.status,
    statusClass: STATUS_CLASS[quote.status] ?? 'badge',
    createdAtLabel: fmtDateEs(quote.created_at),
    generatedAtLabel: fmtDateEs(new Date().toISOString()),
    asesor: quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    logoUrl: opts.logoUrl,
    vehicle: buildVehicle(quote),
    leadName: quote.lead?.full_name ?? null,
    officialDollar: quote.official_dollar,
    blueDollar: quote.blue_dollar,
    unifiedDollar: quote.unified_dollar ?? null,
    exchangeMode: opts.exchangeMode,
    sections,
    amounts: buildAppraisalAmounts(quote, { exchangeMode: opts.exchangeMode }),
    totalUsdBlue: quote.computed_total_usd_blue ?? 0,
    totalUsdOfficial: quote.computed_total_usd ?? 0,
    totalBob: quote.computed_total_bob ?? 0,
    totalBobOfficial: null,
    showBob: opts.showBob,
    participationGuarantee: quote.participation_guarantee ?? 0,
    showParticipationGuarantee: quote.show_participation_guarantee ?? true,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}

/**
 * Las secciones del desglose de una cotización China, desde `china_snapshot`.
 * Una sola fuente: el Desglose del drawer y el mini-desglose de la pestaña
 * Cotizaciones de la ficha leen de acá, así no hay dos criterios.
 */
export function chinaAppraisalSections(
  cs: QuoteDetail['china_snapshot'],
): AppraisalSection[] {
  const constantsUsed =
    (cs?.['constants_used'] as Record<string, unknown> | undefined) ?? null

  const gaPct = pctLabel(snapNum(constantsUsed, 'quote_china_ga_percent'))
  const ivaPct = pctLabel(snapNum(constantsUsed, 'quote_china_iva_percent'))
  const icePct = pctLabel(snapNum(constantsUsed, 'quote_china_ice_percent'))

  const sections: AppraisalSection[] = [
    {
      title: 'Compra y exportación en China',
      items: [
        { label: 'Compra en China', value: snapNum(cs, 'purchase_china') ?? 0 },
        {
          label: 'Documentos de exportación',
          value: snapNum(cs, 'export_docs') ?? 0,
        },
        { label: 'Transferencia a China', value: snapNum(cs, 'transfer') ?? 0 },
      ],
    },
    {
      title: 'Importación',
      items: [
        { label: 'Grúa', value: snapNum(cs, 'crane') ?? 0 },
        { label: 'Transporte', value: snapNum(cs, 'transport') ?? 0 },
        {
          label: 'Comisión logística',
          value: snapNum(cs, 'logistics_commission') ?? 0,
        },
        {
          label: 'Documentos de ingreso',
          value: snapNum(cs, 'entry_docs') ?? 0,
        },
      ],
    },
    {
      title: 'Nacionalización (póliza)',
      items: [
        {
          label: 'GA + IVA + ICE + despacho',
          value: snapNum(cs, 'policy_usd') ?? 0,
          hint: `GA ${gaPct} · IVA ${ivaPct} · ICE ${icePct}`,
        },
      ],
    },
  ]
  return sections
}

/** Cotización China — desde `china_snapshot` (valores históricos, no se recalculan). */
export function buildChinaAppraisalData(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  const cs = quote.china_snapshot
  const sections = chinaAppraisalSections(cs)

  return {
    quoteId: quote.id,
    title: (quote.title ?? quote.vehicle?.name ?? 'Cotización').toUpperCase(),
    vehicleTypeLabel: 'China',
    kindLabel: KIND_LABEL[quote.kind] ?? quote.kind,
    statusLabel: STATUS_LABEL[quote.status] ?? quote.status,
    statusClass: STATUS_CLASS[quote.status] ?? 'badge',
    createdAtLabel: fmtDateEs(quote.created_at),
    generatedAtLabel: fmtDateEs(new Date().toISOString()),
    asesor: quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    logoUrl: opts.logoUrl,
    vehicle: buildVehicle(quote),
    leadName: quote.lead?.full_name ?? null,
    officialDollar: snapNum(cs, 'tc_oficial') ?? quote.official_dollar,
    blueDollar: snapNum(cs, 'tc_paralelo') ?? quote.blue_dollar,
    unifiedDollar: null,
    exchangeMode: opts.exchangeMode,
    sections,
    amounts: buildAppraisalAmounts(quote, { exchangeMode: opts.exchangeMode }),
    totalUsdBlue:
      snapNum(cs, 'total_usd') ?? quote.computed_total_usd_blue ?? 0,
    // Derivado, no guardado (ver `chinaNominalTotalUsd`): China gana un total
    // "oficial" real, distinto del paralelo por la póliza (el único tramo
    // pagado al TC oficial). `0` cuando el snapshot no trae los ocho
    // componentes (una fila anterior a este cálculo, o sembrada a mano) — no
    // hay forma de distinguir eso de "de verdad no hay póliza", así que la
    // tarjeta lo trata igual que cualquier otro `totalUsdOfficial` real; un
    // `hasOfficialTotal` en `null` seguiría sin aplicar acá.
    totalUsdOfficial: chinaNominalTotalUsd(cs),
    totalBob: snapNum(cs, 'total_bob') ?? quote.computed_total_bob ?? 0,
    totalBobOfficial: null,
    showBob: opts.showBob,
    participationGuarantee: 0,
    showParticipationGuarantee: false,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}

/**
 * La sección del desglose de una venta de Oficina: precio acordado menos el
 * descuento, sin póliza. Compartida por el drawer y el mini-desglose.
 */
export function officeAppraisalSections(
  quote: Pick<QuoteDetail, 'fob_or_msrp' | 'discount_usd'>,
): AppraisalSection[] {
  const discount = quote.discount_usd ?? 0
  return [
    {
      title: 'Venta en oficina',
      items: [
        { label: 'Precio acordado', value: quote.fob_or_msrp },
        ...(discount > 0 ? [{ label: 'Descuento', value: -discount }] : []),
      ],
    },
  ]
}

/**
 * Cotización de OFICINA — desde las columnas planas (no hay snapshot).
 *
 * Una sola sección: no hay importación que desglosar, solo el precio acordado y
 * la rebaja. `totalUsdOfficial: null` porque una venta a precio cerrado no tiene
 * un total al cambio oficial distinto del acordado — la misma señal que usa
 * China, y lo que la tarjeta lee para decidir qué totales pinta.
 */
export function buildOfficeAppraisalData(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  const totalUsd = quote.computed_total_usd ?? 0
  const sections = officeAppraisalSections(quote)

  // El boliviano va al TC del selector, igual que la tarjeta de exportación: si
  // se leyera `computed_total_bob` (canónica, siempre al paralelo), en modo
  // oficial la tasación y la tarjeta mostrarían números distintos. Ver el
  // docblock de `officeDisplayRate`.
  const totalBob = officeDisplayBob(
    totalUsd,
    officeDisplayRate(opts.exchangeMode, {
      blue_dollar: quote.blue_dollar,
      official_dollar: quote.official_dollar,
    }),
  )
  // Se calcula siempre, sin condicionar al modo — igual que `totalUsdOfficial`
  // en `buildAppraisalData`: la tarjeta decide si lo pinta según `exchangeMode`.
  const totalBobOfficial = officeDisplayBob(totalUsd, quote.official_dollar)

  return {
    quoteId: quote.id,
    title: (quote.title ?? quote.vehicle?.name ?? 'Cotización').toUpperCase(),
    vehicleTypeLabel: 'Oficina',
    kindLabel: KIND_LABEL[quote.kind] ?? quote.kind,
    statusLabel: STATUS_LABEL[quote.status] ?? quote.status,
    statusClass: STATUS_CLASS[quote.status] ?? 'badge',
    createdAtLabel: fmtDateEs(quote.created_at),
    generatedAtLabel: fmtDateEs(new Date().toISOString()),
    asesor: quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    logoUrl: opts.logoUrl,
    vehicle: buildVehicle(quote),
    leadName: quote.lead?.full_name ?? null,
    officialDollar: quote.official_dollar,
    blueDollar: quote.blue_dollar,
    unifiedDollar: null,
    exchangeMode: opts.exchangeMode,
    sections,
    amounts: buildAppraisalAmounts(quote, { exchangeMode: opts.exchangeMode }),
    totalUsdBlue: totalUsd,
    totalUsdOfficial: null,
    totalBob,
    totalBobOfficial,
    showBob: opts.showBob,
    participationGuarantee: 0,
    showParticipationGuarantee: false,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}

/**
 * Las secciones del desglose de una Compra dealer USA, desde sus columnas (las
 * de USA con el mismo concepto) y `constants_snapshot`. Una sola fuente para el
 * Desglose del drawer y el mini-desglose, como China y Oficina.
 */
export function dealerAppraisalSections(
  quote: Pick<
    QuoteDetail,
    | 'constants_snapshot'
    | 'dealer_container'
    | 'dealer_destination'
    | 'auction'
    | 'fees_percent'
    | 'computed_fees'
    | 'transfer_percent'
    | 'computed_transfer_usa'
    | 'crane'
    | 'transport'
    | 'hybrid_export_cost'
    | 'commission'
    | 'documentation'
    | 'computed_tax_total'
    | 'computed_policy'
  >,
): AppraisalSection[] {
  const snap = quote.constants_snapshot
  const manual = storedDealerPolicyManual(quote)
  const container =
    quote.dealer_container != null ? ` · ${quote.dealer_container} pies` : ''
  return [
    {
      title: `Lado Estados Unidos${container} (al paralelo)`,
      items: [
        { label: 'Precio del dealer', value: quote.auction },
        {
          label: 'Fee / tax del dealer',
          value: quote.computed_fees ?? 0,
          hint: pctLabel(quote.fees_percent),
        },
        {
          label: 'Transferencia',
          value: quote.computed_transfer_usa ?? 0,
          hint: pctLabel(quote.transfer_percent),
        },
        { label: 'Grúa', value: quote.crane },
        {
          // El destino elegido en la tabla de tarifas (§4): sólo acá, no en la tarjeta ni en Compartir.
          label: quote.dealer_destination
            ? `Transporte · ${quote.dealer_destination}`
            : 'Transporte',
          value: quote.transport,
        },
        ...(quote.hybrid_export_cost > 0
          ? [
              {
                label: 'Export híbrido / eléctrico',
                value: quote.hybrid_export_cost,
              },
            ]
          : []),
        { label: 'Comisión', value: quote.commission },
        { label: 'Documentación', value: quote.documentation },
      ],
    },
    {
      title: 'Nacionalización (al oficial)',
      items: manual
        ? [
            {
              label: 'Póliza manual',
              value: storedDealerNationalization(quote),
              hint: 'fijada a mano',
            },
          ]
        : [
            {
              label: 'Impuestos (GA + IVA + ICE)',
              value: quote.computed_tax_total ?? 0,
              hint: `GA ${pctLabel(snapNum(snap, 'ga_percent'))} · IVA ${pctLabel(snapNum(snap, 'iva_percent'))} · ICE ${pctLabel(snapNum(snap, 'ice_percent'))}`,
            },
            { label: 'Despacho', value: quote.computed_policy ?? 0 },
          ],
    },
  ]
}

/** Compra dealer USA — desde sus columnas, que leen como USA: el total
 * paralelo es el del Excel y el «oficial» es la suma nominal. */
export function buildDealerAppraisalData(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  return {
    quoteId: quote.id,
    title: (quote.title ?? 'Cotización').toUpperCase(),
    vehicleTypeLabel: 'Compra dealer USA',
    kindLabel: KIND_LABEL[quote.kind] ?? quote.kind,
    statusLabel: STATUS_LABEL[quote.status] ?? quote.status,
    statusClass: STATUS_CLASS[quote.status] ?? 'badge',
    createdAtLabel: fmtDateEs(quote.created_at),
    generatedAtLabel: fmtDateEs(new Date().toISOString()),
    asesor: quote.creator?.full_name ?? quote.creator?.handle ?? '—',
    logoUrl: opts.logoUrl,
    vehicle: null,
    leadName: quote.lead?.full_name ?? null,
    officialDollar: quote.official_dollar,
    blueDollar: quote.blue_dollar,
    unifiedDollar: null,
    exchangeMode: opts.exchangeMode,
    sections: dealerAppraisalSections(quote),
    amounts: buildAppraisalAmounts(quote, { exchangeMode: opts.exchangeMode }),
    totalUsdBlue: quote.computed_total_usd_blue ?? 0,
    totalUsdOfficial: quote.computed_total_usd ?? 0,
    totalBob: quote.computed_total_bob ?? 0,
    totalBobOfficial: null,
    showBob: opts.showBob,
    participationGuarantee: 0,
    showParticipationGuarantee: false,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}

/**
 * Elige el armador según el origen. Un `switch` exhaustivo en un solo lugar en
 * vez de cuatro ternarios (card, drawer, panel de acciones, historial del
 * lead) que caían en USA con cualquier origen que no conocían — hasta Compra
 * dealer USA, que habría salido con las filas de subasta.
 */
export function appraisalForQuote(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  const source = isImportSource(quote.import_source)
    ? quote.import_source
    : 'usa'
  switch (source) {
    case 'china':
      return buildChinaAppraisalData(quote, opts)
    case 'office':
      return buildOfficeAppraisalData(quote, opts)
    case 'dealer':
      return buildDealerAppraisalData(quote, opts)
    case 'usa':
      return buildAppraisalData(quote, opts)
  }
}
