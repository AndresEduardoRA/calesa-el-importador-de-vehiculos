import { permanentRedirect } from 'next/navigation'

/**
 * Hoja de nivel 3 (fase × embarque), retirada en G11 (§A.1). La reemplaza la
 * **página del embarque**, que G7 construyó y que muestra sus vehículos con
 * selección múltiple y avance en lote — más de lo que esta hoja hacía.
 *
 * La fase de la ruta se pierde a propósito: la página del embarque lista todos
 * sus vehículos, no los de una fase. Recortarla por `?fase=` daría un
 * subconjunto que esa pantalla no sabe explicar.
 */
export default async function FaseEmbarqueRedirectPage({
  params,
}: {
  params: Promise<{ stateId: string; shipmentId: string }>
}) {
  const { shipmentId } = await params
  permanentRedirect(`/logistica/embarques/${shipmentId}`)
}
