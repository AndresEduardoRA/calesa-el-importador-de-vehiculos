import type { DealerInputs } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { SelectedLead } from '@/features/cotizaciones/types'

/**
 * Prefill del cotizador Compra directa USA: el título, el cliente (una
 * cotización iniciada desde un lead no pierde a su cliente) y, en «Cotizar de
 * nuevo» y en Editar, los montos de la cotización de origen. Lo que falta usa el
 * default de la fórmula.
 */
export interface DealerPrefill {
  title?: string | undefined
  lead?: SelectedLead | undefined
  inputs?: Partial<DealerInputs> | undefined
}

/** Los inputs del motor + el título. No hay `kind`: es siempre preventa. */
export type DealerState = DealerInputs & { title: string }

export type { SelectedLead }
