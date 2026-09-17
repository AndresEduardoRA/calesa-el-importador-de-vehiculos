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
 * `ChinaVehicleTabs` / `OfficeVehicleTabs`.
 *
 * **Por qué acá y no en el drawer rápido del listado.** `VehicleQuickDrawerBody`
 * lo monta también el cotizador (maestro-detalle en mobile), así que un control
 * de publicación ahí aparecería en medio de armar una cotización, donde no
 * significa nada. En el listado el estado se lee con el badge de la card; para
 * cambiarlo se entra a la ficha, que además es donde se cambia la fase — la
 * otra mitad de la condición.
 *
 * USA hoy expone sólo `is_public`: `public_highlight` y `public_price_usd`
 * existen en la tabla y en la vista pero todavía no tienen pantalla, a
 * diferencia de China (ver `docs/precio-publico.md` §11).
 */
export function VehicleWebShowcase({
  vehicleId,
  visibility,
  canManage,
}: {
  vehicleId: string
  visibility: WebVisibility
  canManage: boolean
}) {
  const router = useRouter()

  return (
    <PublishToWebPanel
      visibility={visibility}
      defaultsPublic
      canManage={canManage}
      priceSource="Sale de `public_price_usd`, que hoy no tiene pantalla en el CRM: por eso el sitio muestra «Consultar precio» en todo el inventario USA. Cargarlo es el paso siguiente (docs/precio-publico.md)."
      internalNote="Publicar acá no alcanza por sí solo: la vitrina de USA cruza el vehículo con su fase, y la fase se marca como vitrina en Configuración → El camino del vehículo."
      onChange={(patch) => setVehiclePublishing(vehicleId, patch)}
      onSaved={() => router.refresh()}
    />
  )
}
