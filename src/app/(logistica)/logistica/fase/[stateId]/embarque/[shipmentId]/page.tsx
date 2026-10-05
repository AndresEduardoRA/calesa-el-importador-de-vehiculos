import { permanentRedirect } from 'next/navigation'
import { legacyShipmentHref } from '@/features/logistica/queries/shipment-groups'

/**
 * Hoja de nivel 3 (fase × embarque), retirada en G11 (§A.1). Desde el paso de Embarques un
 * embarque es el grupo de vehículos con la misma referencia: el enlace viejo lleva al grupo de la
 * referencia de ese embarque (o a la hoja si no tiene), sin pasar por `/logistica/embarques/[id]`.
 *
 * La fase de la ruta se pierde a propósito: la página del embarque lista todos sus vehículos.
 */
export default async function FaseEmbarqueRedirectPage({
  params,
}: {
  params: Promise<{ stateId: string; shipmentId: string }>
}) {
  const { shipmentId } = await params
  permanentRedirect(await legacyShipmentHref(shipmentId))
}
