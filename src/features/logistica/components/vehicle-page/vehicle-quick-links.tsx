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
 * **En escritorio quedan como texto**, no como tarjetas, porque una fila de 2
 * tarjetas pesa lo mismo que una de 4 (mismo alto, columnas más anchas) — lo
 * que hacía falta ahorrar era la fila entera, no las columnas.
 *
 * **En teléfono, no.** Un enlace de 12,5 px al pie es un objetivo de ~18 px de
 * alto: por debajo del mínimo de 44 px que pide `2a` y, en la práctica, la
 * única forma de salir de esta pantalla hacia la ficha o hacia los archivos.
 * Por debajo de `lg` son dos botones de 48 px en 2×2, alineados con la rejilla
 * de cajones que tienen justo encima — el mismo gesto para las seis salidas
 * de la pantalla. Los `lg:` devuelven el texto exacto de antes.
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
    'flex h-12 items-center justify-center gap-1.5 rounded-xl border border-(--color-line) bg-(--color-surface) text-[13px] font-medium text-(--color-copper-ink) lg:inline-flex lg:h-auto lg:justify-start lg:rounded-none lg:border-0 lg:bg-transparent lg:text-[12.5px] lg:hover:underline'

  return (
    <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1.5 lg:px-1">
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
