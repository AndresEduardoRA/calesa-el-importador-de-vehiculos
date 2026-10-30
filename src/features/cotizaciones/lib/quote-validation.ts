import type { ImportSource, QuoteKind } from '@/types/database'

/** Los tres vínculos posibles a un vehículo concreto. */
export interface QuoteVehicleLinks {
  vehicle_id?: string | null | undefined
  catalog_vehicle_id?: string | null | undefined
  office_vehicle_id?: string | null | undefined
}

/**
 * Una cotización FINAL es una venta real y debe apuntar a un vehículo concreto.
 * Una PREVENTA no exige nada: cotizar contra un link de Copart o un título
 * suelto es el caso normal.
 *
 * Devuelve el mensaje de error, o `null` si el vínculo es válido.
 *
 * ESTO NO ES LA DEFENSA REAL. El CHECK `quotes_final_requires_vehicle`
 * (20260820130000) es el que garantiza la regla, porque la policy
 * "quotes: editar" permite escribir por PostgREST directo sin pasar por acá.
 * Esta función existe para que al asesor le llegue una frase en español en vez
 * del error de constraint crudo de Postgres. Mismo criterio que
 * `catalogo/actions/office-actions.ts`: el chequeo en TypeScript es de UX, la
 * seguridad la aplica la base.
 */
export function assertFinalVehicleLink(
  kind: QuoteKind | string | null | undefined,
  importSource: ImportSource | string,
  links: QuoteVehicleLinks,
): string | null {
  if (kind !== 'final') {
    return null
  }

  if (importSource === 'usa') {
    return links.vehicle_id
      ? null
      : 'Una cotización final USA necesita un vehículo del inventario. Vinculá o creá el vehículo antes de marcarla como final.'
  }

  if (importSource === 'china') {
    return links.catalog_vehicle_id || links.office_vehicle_id
      ? null
      : 'Una cotización final necesita un vehículo del catálogo China o del catálogo Oficina.'
  }

  // Venta en plaza: el vehículo está publicado en el catálogo Oficina y no hay
  // otro vínculo válido. El CHECK (20260821120000) tampoco acepta otro.
  if (importSource === 'office') {
    return links.office_vehicle_id
      ? null
      : 'Una cotización final de oficina necesita un vehículo del catálogo Oficina.'
  }

  // Compra directa USA: no tiene vehículo, así que nunca es final
  // (quotes_dealer_preventa_chk, 20261030120000). Cuando se compra, se crea el
  // vehículo USA y la final se cotiza ahí.
  if (importSource === 'dealer') {
    return DEALER_PRELIMINARY_ONLY
  }

  return `Origen de cotización desconocido: ${importSource}.`
}

/** Por qué una Compra directa USA no pasa a final. El mismo texto en el
 * cotizador, en «Convertir en venta» y en `convert_quote_to_sale` (SQL). */
export const DEALER_PRELIMINARY_ONLY =
  'Una compra directa USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.'

/**
 * Por qué Compartir, Tasación, Editar y «Cotizar de nuevo» están deshabilitados
 * en una Compra directa USA: su tarjeta, su informe y sus prefills son la Parte
 * B (docs/PLAN.md). Mientras tanto, mejor un botón gris que diga por qué que uno
 * que caiga en el cotizador o la tarjeta de USA.
 */
export const DEALER_NOT_YET = 'Todavía no disponible en una compra directa USA.'
