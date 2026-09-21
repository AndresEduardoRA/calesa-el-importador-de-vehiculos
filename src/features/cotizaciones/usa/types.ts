import type { computeQuote } from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { Vehicle } from '@/types/database'

export type VehicleType = 'moto' | 'auto' | 'usa_chile' | 'hybrid'

export interface LinkedVehicle extends Pick<
  Vehicle,
  'lot' | 'name' | 'image_url'
> {
  id?: Vehicle['id']
  vehicleIncomplete?: boolean | undefined
}

export interface WizardState {
  // Link
  title: string
  lotOrUrl: string
  linkedVehicle: LinkedVehicle | null
  // Step 2
  auction: number
  fees_percent: number
  transfer_percent: number
  // Step 3
  vehicleType: VehicleType | null
  crane: number
  transport: number
  commission: number
  documentation: number
  hybrid_export_cost: number
  special_usa_account_enabled: boolean
  special_usa_account: number
  // Step 4
  fob_or_msrp: number
  gasoline_dp_factor: number
  flete: number
  sure_percent: number
  gto_pto: number
  gto_garage: number
  utility: number
  // Step 5
  ga_percent: number
  iva_percent: number
  ice_percent: number
  policy_garage_invoice: number
  policy_agencia: number
  policy_gas_and_sao: number
  policy_sales_invoice: number
  policy_storage: number
  official_dollar: number
  blue_dollar: number
  customs_dollar: number
  participation_guarantee_percent: number
  showParticipationGuarantee: boolean
  // Final
  leadId: string
  kind: 'preliminary' | 'final'
  // Invoice (visible when kind === "final")
  /** Vehículo del catálogo Oficina vinculado (venta en plaza). */
  officeVehicleId: string | null
  invoice_number: string
  invoice_url: string
  invoice_amount_usd: number | null
  invoice_date: string
}

/**
 * Adjunto elegido en el wizard pero todavía no subido: la cotización aún no
 * existe y `quote_attachments.quote_id` es FK NOT NULL. Se retiene en memoria y
 * se sube recién al crear la cotización, contra su id nuevo. Por eso vive fuera
 * de `WizardState` (que son datos puros de la cotización) y no se persiste.
 */
export interface PendingAttachment {
  /** Clave local para React y para quitarlo de la lista antes de subir. */
  id: string
  file: File
  kind: 'invoice' | 'other'
}

/** Optional prefill passed from "Cotizar de nuevo". */
export interface WizardPrefill {
  state?: Partial<WizardState>
  lead?: { id: string; name: string } | null
}

/** Settings-derived defaults used for XCell revert buttons. */
export interface WizardDefaults {
  fees_percent: number
  transfer_percent: number
  commission: number
  documentation: number
  hybrid_export_cost: number
  special_usa_account: number
  gasoline_dp_factor: number
  flete: number
  sure_percent: number
  gto_pto: number
  gto_garage: number
  utility: number
  ga_percent: number
  iva_percent: number
  ice_percent: number
  policy_garage_invoice: number
  policy_agencia: number
  policy_gas_and_sao: number
  policy_sales_invoice: number
  policy_storage: number
  official_dollar: number
  blue_dollar: number
  customs_dollar: number
  participation_guarantee_percent: number
}

/** Resultado de `computeQuote` para los inputs actuales del wizard. */
export type QuoteComputed = ReturnType<typeof computeQuote>

/** Actualizador parcial del estado, compartido por todas las secciones. */
export type WizardUpdate = (updates: Partial<WizardState>) => void

/** Props comunes a las secciones presentacionales del formulario. */
export interface WizardSectionProps {
  state: WizardState
  update: WizardUpdate
  defaults: WizardDefaults
  computed: QuoteComputed
}
