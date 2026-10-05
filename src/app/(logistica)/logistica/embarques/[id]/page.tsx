import { permanentRedirect } from 'next/navigation'
import { legacyShipmentHref } from '@/features/logistica/queries/shipment-groups'

/**
 * El detalle de un embarque por su id de `shipments` ya no existe: desde el paso de Embarques
 * (docs/auditoria-coherencia.md, H4–H7) un embarque es el grupo de vehículos con la misma
 * referencia (`/logistica/embarques/grupo?ref=…`). Una notificación o un marcador viejo llega al
 * grupo de la referencia de ese embarque —`shipments` quedó congelada y sólo se lee para esto—, o
 * a la hoja si no tiene referencia o no se ve.
 */
export default async function EmbarqueLegacyRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  permanentRedirect(await legacyShipmentHref(id))
}
