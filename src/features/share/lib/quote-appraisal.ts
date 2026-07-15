import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'
import {
  snapNum,
  snapStr,
} from '@/features/cotizaciones/list/components/quote-accordion/utils'
import {
  STATUS_CLASS,
  STATUS_LABEL,
  KIND_LABEL,
  VEHICLE_TYPE_LABELS,
} from '@/features/cotizaciones/constants'

/** Superset de `QuoteWithLinks` con los campos que solo trae el detalle (A1/A2). */
export type QuoteDetail = QuoteWithLinks & {
  participation_guarantee_percent: number
  reported_by: string | null
  reported_at: string | null
  report_reason: string | null
  vehicle:
    | (QuoteWithLinks['vehicle'] & {
        vin?: string | null
      })
    | null
}

export type AppraisalLineItem = {
  label: string
  value: number
  hint?: string
}

export type AppraisalSection = {
  title: string
  items: AppraisalLineItem[]
}

export type QuoteAppraisalAttachment = {
  id: string
  filename: string
  kind: string
  sizeBytes: number | null
  createdAt: string
  signedUrl: string | null
  storagePath: string
}

export type QuoteAppraisalVehicle = {
  name: string
  year: number | null
  lot: string
  vin: string | null
  imageUrl: string | null
  color: string | null
  mileage: number | null
  transmission: string | null
  engineType: string | null
  cylinders: string | null
  drivetrain: string | null
  fuelType: string | null
  primaryDamage: string | null
  secondaryDamage: string | null
  hasKey: boolean | null
  runAndDrive: boolean | null
  titleCode: string | null
  auctionDate: string | null
  auctionEndAt: string | null
  yardTimeZone: string | null
  sourceUrl: string | null
}

export type QuoteAppraisalData = {
  quoteId: string
  isChina: boolean
  title: string
  vehicleTypeLabel: string | null
  kindLabel: string
  statusLabel: string
  statusClass: string
  createdAtLabel: string
  generatedAtLabel: string
  asesor: string
  logoUrl?: string | null | undefined

  vehicle: QuoteAppraisalVehicle | null
  leadName: string | null

  officialDollar: number
  blueDollar: number
  unifiedDollar: number | null
  exchangeMode: 'official' | 'blue' | 'both'

  sections: AppraisalSection[]

  totalUsdBlue: number
  /** null cuando no aplica un total "oficial" separado (p.ej. China). */
  totalUsdOfficial: number | null
  totalUnified: number | null
  totalBob: number
  showBob: boolean
  participationGuarantee: number
  showParticipationGuarantee: boolean

  attachments: QuoteAppraisalAttachment[]

  reportsCount: number
  reportReason: string | null
  reportedAtLabel: string | null
}

export const DISCLAIMER =
  'Nota: Esta es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día que se realicen los pagos.'

function fmtDateEs(iso: string): string {
  return new Date(iso).toLocaleDateString('es-BO', {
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

type BuildOpts = {
  exchangeMode: 'official' | 'blue' | 'both'
  showBob: boolean
  logoUrl?: string | null | undefined
  attachments: QuoteAppraisalAttachment[]
}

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
    isChina: false,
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
    totalUsdBlue: quote.computed_total_usd_blue ?? 0,
    totalUsdOfficial: quote.computed_total_usd ?? 0,
    totalUnified: quote.computed_total_unified ?? null,
    totalBob: quote.computed_total_bob ?? 0,
    showBob: opts.showBob,
    participationGuarantee: quote.participation_guarantee ?? 0,
    showParticipationGuarantee: quote.show_participation_guarantee ?? true,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}

/** Cotización China — desde `china_snapshot` (valores históricos, no se recalculan). */
export function buildChinaAppraisalData(
  quote: QuoteDetail,
  opts: BuildOpts,
): QuoteAppraisalData {
  const cs = quote.china_snapshot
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

  return {
    quoteId: quote.id,
    isChina: true,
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
    totalUsdBlue:
      snapNum(cs, 'total_usd') ?? quote.computed_total_usd_blue ?? 0,
    totalUsdOfficial: null,
    totalUnified: null,
    totalBob: snapNum(cs, 'total_bob') ?? quote.computed_total_bob ?? 0,
    showBob: opts.showBob,
    participationGuarantee: 0,
    showParticipationGuarantee: false,
    attachments: opts.attachments,
    reportsCount: quote.reports_count ?? 0,
    reportReason: quote.report_reason ?? null,
    reportedAtLabel: quote.reported_at ? fmtDateEs(quote.reported_at) : null,
  }
}
