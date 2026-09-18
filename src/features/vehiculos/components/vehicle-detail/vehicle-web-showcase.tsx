'use client'

import { useRouter } from 'next/navigation'
import {
  PublishToWebPanel,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setVehiclePublishing } from '@/features/vehiculos/actions/publish-actions'

/**
 * Envoltura cliente del panel de vitrina para la ficha de un vehículo USA.
 *
 * Existe sólo porque la página es un Server Component y no puede pasarle un
 * `onSaved` que llame `router.refresh()` — mismo motivo y mismo tamaño que
 * `ChinaVehicleTabs` / `OfficeVehicleTabs`. Se monta en su propia tab
 * «Vitrina», igual que China: publicar es una decisión aparte de editar la
 * ficha.
 *
 * **Por qué acá y no en el drawer rápido del listado.** `VehicleQuickDrawerBody`
 * lo monta también el cotizador (maestro-detalle en mobile), así que un control
 * de publicación ahí aparecería en medio de armar una cotización, donde no
 * significa nada. En el listado el estado se lee con el badge de la card; para
 * cambiarlo se entra a la ficha, que además es donde se cambia la fase — la
 * otra mitad de la condición.
 */
export function VehicleWebShowcase({
  vehicleId,
  visibility,
  canManage,
  highlight,
  priceOverride,
}: {
  vehicleId: string
  visibility: WebVisibility
  canManage: boolean
  highlight: boolean
  priceOverride: { usd: number | null; note: string | null }
}) {
  const router = useRouter()

  return (
    <PublishToWebPanel
      visibility={visibility}
      defaultsPublic
      canManage={canManage}
      highlight={highlight}
      priceOverride={priceOverride}
      priceSource="Hoy el sitio publica este número tal cual. Cuando exista el rango automático (docs/precio-publico.md) el precio se va a derivar de la fórmula del cotizador, y este campo pasa a ser el override de la BASE de ese cálculo: si tiene valor, manda y la fórmula no corre para este vehículo. No es un precio paralelo ni convive con el calculado."
      internalNote="Publicar acá no alcanza por sí solo: la vitrina de USA cruza el vehículo con su fase, y la fase se marca como vitrina en Configuración → El camino del vehículo."
      onChange={(patch) => setVehiclePublishing(vehicleId, patch)}
      onSaved={() => router.refresh()}
    />
  )
}
