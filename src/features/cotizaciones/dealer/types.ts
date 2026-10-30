import type { DealerInputs } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { SelectedLead } from '@/features/cotizaciones/types'

/**
 * Prefill del cotizador Compra directa USA. En la Parte A sólo llegan el
 * título y el cliente (una cotización iniciada desde un lead no pierde a su
 * cliente); los montos de «Cotizar de nuevo» y de Editar son la Parte B
 * (docs/PLAN.md).
 */
export interface DealerPrefill {
  title?: string | undefined
  lead?: SelectedLead | undefined
}

/** Los inputs del motor + el título. No hay `kind`: es siempre preventa. */
export type DealerState = DealerInputs & { title: string }

export type { SelectedLead }
