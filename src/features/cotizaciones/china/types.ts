import type {
  ChinaConstantField,
  ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { QuoteKind } from '@/types/database'

export interface ChinaPrefill {
  catalog_vehicle_id: string | null
  office_vehicle_id?: string | null | undefined
  title?: string | undefined
  purchase_china?: number | undefined
  transport?: number | undefined
  blue_dollar?: number | undefined
  official_dollar?: number | undefined
  /**
   * Póliza fijada a mano en la cotización de origen (`china_snapshot` con
   * `policy_manual: true`). Ausente = póliza por fórmula.
   */
  policy_manual_usd?: number | undefined
  lead?: SelectedLead | undefined
  /** Sólo lo usa el editor: «Cotizar de nuevo» siempre arranca en preventa. */
  kind?: ChinaKind | undefined
  /** Ídem: el invoice pertenece a la cotización, no se copia al recotizar. */
  invoice?:
    | {
        invoice_number: string
        invoice_url: string
        invoice_amount_usd: number | null
        invoice_date: string
      }
    | undefined
  /**
   * Constantes congeladas en `china_snapshot.constants_used` de la cotización
   * de origen. Sin esto, recotizar una cotización vieja la recalcularía con
   * los valores globales de HOY y daría otro total sin avisar.
   */
  constants?: Partial<Record<ChinaConstantField, number>> | undefined
}

/** Mismo vocabulario que el resto: `quotes.kind` vive en `@/types/database`. */
export type ChinaKind = QuoteKind

export type ChinaState = ChinaInputs & {
  title: string
  catalog_vehicle_id: string | null
  /** Vehículo del catálogo Oficina vinculado (venta en plaza). */
  office_vehicle_id: string | null
  kind: ChinaKind
  /** Precio negociado: cuando está desvinculado reemplaza al MSRP en el cálculo. */
  negotiated_price: number
  /** true = sincronizado con el MSRP de tabla (`fob_or_msrp`). */
  negotiated_linked: boolean
  // Datos de la factura DEL PROVEEDOR, igual que en USA. Sólo se persisten
  // cuando `kind === 'final'`.
  invoice_number: string
  invoice_url: string
  invoice_amount_usd: number | null
  invoice_date: string
}

export type { SelectedLead }
