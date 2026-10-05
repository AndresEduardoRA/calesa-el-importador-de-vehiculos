/**
 * «Pertenece a»: a qué embarque y a qué declaración de aduana pertenece un
 * vehículo, ya como texto y enlace. Lo comparten La cadena (columna «Pertenece
 * a»), «¿Dónde está?» y las dos fichas: un solo lugar arma el destino de cada
 * enlace, para que no haya cuatro copias del formato. Puro, sin I/O ni React.
 *
 * Un embarque no es una fila propia: es el grupo de vehículos con la misma
 * referencia (`vehicle_transport.booking_reference`), y su página recibe la
 * referencia por query (`shipmentGroupHref`). La declaración sí es una entidad
 * (`/logistica/declaraciones/[id]`).
 */

import { shipmentGroupHref } from './shipment-groups'

export interface BelongsToLink {
  label: string
  href: string
}

export interface BelongsToLinks {
  /** El grupo de embarque, o `null` si el vehículo no tiene referencia. */
  shipment: BelongsToLink | null
  /** La declaración activa, o `null` si no está amparado por ninguna. */
  declaration: BelongsToLink | null
}

/** Lo que dice el enlace de una declaración sin número de DUI cargado. */
export const DECLARATION_WITHOUT_NUMBER = 'Sin número de DUI'

/** La página de una declaración de aduana. */
export function declarationHref(declarationId: string): string {
  return `/logistica/declaraciones/${declarationId}`
}

/**
 * Los enlaces de «Pertenece a» de un vehículo. Una referencia en blanco no es
 * un embarque (la vista ya la entrega `null`, pero acá no se confía en eso para
 * no armar un enlace a un grupo vacío); una declaración sin número se nombra
 * igual, porque sigue siendo una declaración a la que se puede ir.
 */
export function belongsToLinks({
  shipmentReference,
  declarationId,
  declarationNumber,
}: {
  shipmentReference: string | null | undefined
  declarationId: string | null | undefined
  declarationNumber: string | null | undefined
}): BelongsToLinks {
  const reference = shipmentReference?.trim() ?? ''
  const dui = declarationNumber?.trim() ?? ''
  return {
    shipment: reference
      ? { label: reference, href: shipmentGroupHref(reference) }
      : null,
    declaration: declarationId
      ? {
          label: dui || DECLARATION_WITHOUT_NUMBER,
          href: declarationHref(declarationId),
        }
      : null,
  }
}
