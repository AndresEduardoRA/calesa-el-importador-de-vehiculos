import type {
  DealerContainer,
  DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { DealerPriceCondition } from '@/features/catalogo/lib/dealer-prices'

/**
 * Prefill del cotizador Compra dealer USA: el título, el cliente (una
 * cotización iniciada desde un lead no pierde a su cliente) y, en «Cotizar de
 * nuevo» y en Editar, los montos de la cotización de origen. Lo que falta usa el
 * default de la fórmula.
 *
 * Los montos viajan por contenedor (`transport_20/40`, `hybrid_export_20/40`):
 * el cotizador de alta es siempre una pareja (docs/dealer-pareja.md §3).
 */
export interface DealerPrefill {
  title?: string | undefined
  /**
   * La ficha del catálogo dealer vinculada (`quotes.dealer_vehicle_id`). Montar el
   * cotizador nunca la «aplica»: sólo la lee para dibujar el botón; el título, el
   * precio y el tipo ya vienen en este mismo prefill (de la cotización o de la ficha).
   */
  dealer_vehicle_id?: string | undefined
  /**
   * Qué precio de la ficha entró a «Precio del dealer» (nuevo o usado, D5): el que se
   * guardó en `constants_snapshot.dealer_price_condition`, o el que eligió el «Cotizar»
   * de la ficha. Sólo viaja con `dealer_vehicle_id`.
   */
  dealer_price_condition?: DealerPriceCondition | undefined
  lead?: SelectedLead | undefined
  inputs?: Partial<DealerPairInputs> | undefined
  /** El destino de transporte guardado (§4); sólo viaja cuando la fuente es una pareja. */
  destination?: string | undefined
  /**
   * Sólo al EDITAR una dealer SUELTA (anterior a la pareja): su contenedor. El
   * cotizador la abre en el modo de siempre, con su selector. Sin `container` ni
   * `pair`, el cotizador es el de la pareja.
   */
  container?: DealerContainer | undefined
  /**
   * Sólo al EDITAR una PAREJA: su `dealer_pair_id` y el `updated_at` que se leyó,
   * **como string** (un `Date` pierde los microsegundos y cada guardado daría
   * 409). Es el token de `update_dealer_quote_pair`.
   */
  pair?: { id: string; updatedAt: string } | undefined
}

/**
 * Lo que edita el cotizador. `container === null` es la PAREJA (las dos versiones
 * a la vez); un valor es una dealer suelta que se edita con su selector. El motor
 * de cada contenedor se obtiene con `dealerInputsOf`.
 */
export type DealerState = DealerPairInputs & {
  title: string
  /** La ficha del catálogo dealer vinculada, o `null` (el título libre de siempre). */
  dealer_vehicle_id: string | null
  /**
   * Qué precio de la ficha vinculada se usó (D5), o `null`: sin ficha, una ficha sin
   * precio o una cotización anterior. Se guarda en el snapshot, compartido por la pareja.
   */
  dealer_price_condition: DealerPriceCondition | null
  /** El destino de transporte elegido en la tabla de tarifas; `null` si se tipeó a mano. */
  destination: string | null
  container: DealerContainer | null
}

export type { SelectedLead }
