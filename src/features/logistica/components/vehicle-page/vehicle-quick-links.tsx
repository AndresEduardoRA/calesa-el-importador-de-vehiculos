import Link from 'next/link'
import { Car, FolderOpen } from 'lucide-react'

/**
 * Los dos atajos que **no** tienen ya un lugar en la pantalla nueva.
 *
 * Antes eran 4 (`docs/rediseno/logistica.dc.html`, "Vehículo · ficha"), en
 * una fila de tarjetas. Con los cuatro cajones de `1a`, dos quedaron
 * duplicados y se sacaron — no por gusto, por presupuesto de alto: a
 * 1440×900 sin ellos la pantalla entraba justo, con ellos se pasaba por el
 * alto exacto de esta fila:
 *
 * - **Gastos** → ya es el cajón *Plata*, un clic arriba.
 * - **La cadena** → ya está en la sidebar de la sección (`LogisticsSidebar`,
 *   siempre visible), y el riel de 3 fases ya dice en qué fase está.
 *
 * Quedan como texto, no como tarjetas, porque una fila de 2 tarjetas pesa
 * lo mismo que una de 4 (mismo alto, columnas más anchas) — lo que hacía
 * falta ahorrar era la fila entera, no las columnas.
 *
 * - **Ficha comercial** (`/vehiculos/usa/{id}`) — la vista de venta de este
 *   mismo vehículo. `BelongsToCard` (cajón *Viaja con*) linkea a la sección
 *   Relaciones (cliente y cotización), que es otra cosa; esto es la ficha
 *   entera.
 * - **Archivos** (`/logistica/archivos/vehiculo/{id}`) — el explorador de
 *   archivos por vehículo (G9), que trae también los documentos de otras
 *   fases y el historial de subida; el checklist del cajón *Documentos*
 *   solo muestra lo esperado hasta la fase actual.
 */
export function VehicleQuickLinks({
  vehicleId,
  documentsCount,
}: {
  vehicleId: string
  documentsCount: number
}) {
  const linkClassName =
    'inline-flex items-center gap-1.5 text-[12.5px] font-medium text-(--color-copper-ink) hover:underline'

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1">
      <Link href={`/vehiculos/usa/${vehicleId}`} className={linkClassName}>
        <Car size={14} /> Ficha comercial
      </Link>
      <Link
        href={`/logistica/archivos/vehiculo/${vehicleId}`}
        className={linkClassName}
      >
        <FolderOpen size={14} /> Archivos
        <span className="tabular text-(--color-ink-faint)">
          ({documentsCount})
        </span>
      </Link>
    </div>
  )
}
