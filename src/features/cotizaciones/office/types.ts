import type { OfficeInputs } from '@/features/cotizaciones/office/lib/build-quote-office'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { QuoteKind } from '@/types/database'

/**
 * Prefill del wizard Oficina. Espejo de `china/types.ts`, más corto: no hay
 * constantes congeladas que recuperar (una venta en plaza no tiene ninguna).
 */
export interface OfficePrefill {
  office_vehicle_id: string | null
  title?: string | undefined
  agreed_price_usd?: number | undefined
  discount_usd?: number | undefined
  blue_dollar?: number | undefined
  official_dollar?: number | undefined
  customs_dollar?: number | undefined
  lead?: SelectedLead | undefined
  /** Sólo lo usa el editor: «Cotizar de nuevo» siempre arranca en preventa. */
  kind?: QuoteKind | undefined
  /** Ídem: el invoice pertenece a la cotización, no se copia al recotizar. */
  invoice?:
    | {
        invoice_number: string
        invoice_url: string
        invoice_amount_usd: number | null
        invoice_date: string
      }
    | undefined
}

/** Los inputs del motor + lo que el wizard necesita alrededor. */
export type OfficeState = OfficeInputs & {
  title: string
  office_vehicle_id: string | null
  kind: QuoteKind
  // Datos de la factura, igual que en USA y China. Sólo se persisten cuando
  // `kind === 'final'`.
  invoice_number: string
  invoice_url: string
  invoice_amount_usd: number | null
  invoice_date: string
}

export type { SelectedLead }
