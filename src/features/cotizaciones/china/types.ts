import type { ChinaInputs } from '@/features/cotizaciones/china/lib/build-quote-china'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { QuoteKind } from '@/types/database'

export interface ChinaPrefill {
  catalog_vehicle_id: string | null
  title?: string | undefined
  purchase_china?: number | undefined
  transport?: number | undefined
  blue_dollar?: number | undefined
  official_dollar?: number | undefined
  lead?: SelectedLead | undefined
}

/** Mismo vocabulario que el resto: `quotes.kind` vive en `@/types/database`. */
export type ChinaKind = QuoteKind

export type ChinaState = ChinaInputs & {
  title: string
  catalog_vehicle_id: string | null
  kind: ChinaKind
  /** Precio negociado: cuando está desvinculado reemplaza al MSRP en el cálculo. */
  negotiated_price: number
  /** true = sincronizado con el MSRP de tabla (`fob_or_msrp`). */
  negotiated_linked: boolean
}

export type { SelectedLead }
