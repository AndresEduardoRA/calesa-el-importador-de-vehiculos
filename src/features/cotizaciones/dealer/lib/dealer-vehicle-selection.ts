import {
  dealerVehicleTypeChange,
  type DealerTypeChangeContext,
} from '@/features/cotizaciones/dealer/lib/dealer-vehicle-type'
import {
  isVehicleType,
  VEHICLE_TYPE_OPTIONS,
} from '@/features/cotizaciones/lib/vehicle-type'
import type { DealerState } from '@/features/cotizaciones/dealer/types'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
import type { DealerVehicleRow } from '@/features/catalogo/types'
import {
  dealerPriceFor,
  type DealerPriceCondition,
  type DealerPrices,
} from '@/features/catalogo/lib/dealer-prices'

/**
 * Lo que el cotizador necesita saber de una ficha para vincularla: su id, el título,
 * el tipo y los dos precios sugeridos. La portada y el resto sólo se dibujan.
 */
export type DealerVehicleLink = Pick<
  DealerVehicleRow,
  | 'id'
  | 'title'
  | 'vehicle_type'
  | 'dealer_price_new_usd'
  | 'dealer_price_used_usd'
>

/** Lo que cambia en el cotizador al elegir (o soltar) una ficha. */
export interface DealerVehicleSelection {
  /** El parche del estado del cotizador. */
  patch: Partial<DealerState>
  /**
   * `true` = «Precio del dealer» viene de la ficha (punto «sugerido»); `false` =
   * se apaga; `null` = no se toca (la ficha no trae precio: el precio de antes
   * sigue siendo lo que era).
   */
  priceSuggested: boolean | null
  /**
   * Sólo al EDITAR una guardada, con un tipo distinto al de la cotización: el tipo
   * que la ficha propone. El cotizador lo ofrece en un aviso y recién al aplicarlo
   * corre la regla de la pill. `null` = nada que ofrecer.
   */
  typeOffer: VehicleType | null
}

/**
 * Qué pasa con lo escrito a mano al elegir una ficha (docs/catalogo-dealer.md §4.2).
 * Pura: la regla vive acá y se prueba sin React.
 *
 * - **Vínculo y título**: los de la ficha, siempre. Pisan lo escrito.
 * - **Precio del dealer** (D5): el de `dealerPriceFor(ficha, condition)` —con un
 *   solo precio entra ese sin preguntar; con los dos, el de la condición que eligió
 *   el asesor—. Pisa lo escrito, también al editar, y queda «sugerido». Sin precio
 *   que aplicar, no se toca.
 * - **Condición** (nuevo / usado): la del precio aplicado; `null` si no se aplicó
 *   ninguno (el número que queda no salió de esta ficha).
 * - **Tipo, en una cotización nueva**: el de la ficha, por `dealerVehicleTypeChange`
 *   —la misma función que una pill—, que repone documentación y export y traslada
 *   el factor DP. Con el mismo tipo no toca nada.
 * - **Tipo, editando una guardada**: no cambia solo (repondría documentación y
 *   export de una cotización que un cliente ya vio); se devuelve como `typeOffer`.
 * - Todo lo demás (fee, transferencia, grúa, DP, póliza): nada. La ficha no sabe de eso.
 */
export function dealerVehicleSelection(
  current: Pick<DealerState, 'vehicle_type' | 'gasoline_dp_factor'>,
  vehicle: DealerVehicleLink,
  ctx: DealerTypeChangeContext & {
    editing: boolean
    /** La que eligió el asesor; sólo importa si la ficha tiene los dos precios. */
    condition?: DealerPriceCondition | null | undefined
  },
): DealerVehicleSelection {
  const price = dealerPriceFor(vehicle, ctx.condition)
  const patch: Partial<DealerState> = {
    dealer_vehicle_id: vehicle.id,
    title: vehicle.title,
    dealer_price_condition: price?.condition ?? null,
    ...(price ? { dealer_price: price.price } : {}),
  }

  const differs =
    isVehicleType(vehicle.vehicle_type) &&
    vehicle.vehicle_type !== current.vehicle_type
  let typeOffer: VehicleType | null = null
  if (differs) {
    if (ctx.editing) {
      typeOffer = vehicle.vehicle_type as VehicleType
    } else {
      Object.assign(
        patch,
        dealerVehicleTypeChange(
          current,
          vehicle.vehicle_type as VehicleType,
          ctx,
        ),
      )
    }
  }

  return {
    patch,
    priceSuggested: price ? true : null,
    typeOffer,
  }
}

/**
 * Cambiar entre nuevo y usado con la ficha ya vinculada (el control bajo «Precio del
 * dealer», D5): pisa el precio con el de la otra condición y lo deja «sugerido», como
 * elegir. No toca título ni tipo. `null` si la ficha no tiene precio para esa condición.
 */
export function dealerPriceConditionChange(
  vehicle: DealerPrices,
  condition: DealerPriceCondition,
): DealerVehicleSelection | null {
  const price = dealerPriceFor(vehicle, condition)
  if (!price || price.condition !== condition) {
    return null
  }
  return {
    patch: { dealer_price: price.price, dealer_price_condition: condition },
    priceSuggested: true,
    typeOffer: null,
  }
}

/**
 * Soltar la ficha: el vínculo y, con él, la condición (decidido el 2026-11-06: dice
 * qué precio de la ficha se usó, y sin ficha no hay cuál). Título, precio y tipo se
 * quedan (§4.3).
 */
export function dealerVehicleUnlink(): DealerVehicleSelection {
  return {
    patch: { dealer_vehicle_id: null, dealer_price_condition: null },
    priceSuggested: false,
    typeOffer: null,
  }
}

/**
 * Un tipo que llega por la URL **sin sus montos** (el «Cotizar» de una ficha pasa
 * `vehicle_type` y nada más): documentación y factor DP por la regla de la pill,
 * partiendo de los defaults de la fórmula. Lo que la URL sí trae (recotizar y editar
 * llevan todo lo guardado) no se pisa. Devuelve el parche; vacío si no hay nada que
 * reponer.
 */
export function dealerArrivingTypePatch(
  base: Pick<DealerState, 'vehicle_type' | 'gasoline_dp_factor'>,
  arriving: {
    vehicle_type?: VehicleType | undefined
    documentation?: number | undefined
    gasoline_dp_factor?: number | undefined
  },
  ctx: DealerTypeChangeContext,
): Partial<Pick<DealerState, 'documentation' | 'gasoline_dp_factor'>> {
  if (
    arriving.vehicle_type === undefined ||
    arriving.vehicle_type === base.vehicle_type
  ) {
    return {}
  }
  const rule = dealerVehicleTypeChange(base, arriving.vehicle_type, ctx)
  return {
    ...(arriving.documentation === undefined
      ? { documentation: rule.documentation }
      : {}),
    ...(arriving.gasoline_dp_factor === undefined
      ? { gasoline_dp_factor: rule.gasoline_dp_factor }
      : {}),
  }
}

/** El rótulo del tipo que el aviso ofrece («Moto», «Auto Gasolina»…). */
export function dealerTypeOfferLabel(type: VehicleType): string {
  return VEHICLE_TYPE_OPTIONS.find((o) => o.key === type)?.label ?? type
}
