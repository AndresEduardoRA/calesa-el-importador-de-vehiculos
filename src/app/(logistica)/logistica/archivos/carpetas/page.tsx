import { FolderOpen, Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { FolderGrid, FilesGroupBySwitch } from '@/features/logistica/components'
import { buildFilesQueryString } from '@/features/logistica/lib/files-filters'
import {
  buildLogisticsFilterGroups,
  LOGISTICS_SORT,
} from '@/features/logistica/lib/logistics-filters'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import {
  filterDocumentTypes,
  getFilesDocumentTypes,
  getVehicleFileFolders,
} from '@/features/logistica/queries/logistics-files'
import { getLogisticsNavBadges } from '@/features/logistica/queries/nav-badges'
import { LOGISTICS_LIST_PAGE_SIZE } from '@/features/logistica/queries/logistics-vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * El explorador de archivos: carpetas por criterio, un solo nivel, hoja =
 * grilla. El vocabulario de URL (`?por=` para el criterio, `?page=` para la
 * página) lo compartía con el explorador de fases, que G11 retiró; es hoy la
 * única superficie de carpetas que queda.
 *
 * **Vive acá, no en la raíz de `/logistica/archivos`, desde G9**: la raíz pasó
 * a ser la vista por tareas, y esta
 * pantalla —sin cambios de lógica, es una mudanza de ruta— quedó detrás del
 * botón `Ver carpetas` que esa vista dibuja al pie. Las dos hojas
 * (`archivos/vehiculo/[id]`, `archivos/tipo/[id]`) no se movieron: siguen
 * exactamente donde estaban.
 *
 * El índice es `vehicle_documents`, nunca `storage.objects`: listar Storage
 * directamente saltearía la RLS de la tabla, que es lo único que recorta los
 * documentos por vehículo.
 *
 * Las dos ramas filtran cosas distintas y por eso montan el panel distinto: por
 * vehículo se filtran vehículos (el mismo esquema y la misma memoria que el
 * resto de `/logistica`), y por tipo se lista un catálogo de decenas de filas
 * al que solo le aplica el buscador.
 */
export default async function LogisticsFilesFoldersPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const por = sp.por === 'tipo' ? 'tipo' : 'vehiculo'

  const filterOptions =
    por === 'vehiculo' ? await getLogisticsFilterOptions() : null

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Archivos"
        subtitle="Documentos del ciclo logístico: carpetas por vehículo, o por tipo de documento."
      />

      <FilterShell
        storageKey={por === 'vehiculo' ? 'logistica' : 'logistica-tipos'}
        searchPlaceholder={
          por === 'vehiculo'
            ? 'Buscar por lote, nombre o VIN…'
            : 'Buscar tipo de documento…'
        }
        groups={filterOptions ? buildLogisticsFilterGroups(filterOptions) : []}
        {...(por === 'vehiculo' ? { sort: LOGISTICS_SORT } : {})}
        toolbarExtra={<FilesGroupBySwitch por={por} />}
      >
        {por === 'tipo' ? (
          <CarpetasPorTipo sp={sp} />
        ) : (
          <CarpetasPorVehiculo sp={sp} page={page} />
        )}
      </FilterShell>
    </section>
  )
}

async function CarpetasPorVehiculo({
  sp,
  page,
}: {
  sp: FilterSearchParams
  page: number
}) {
  const { folders, total, hasAnyAccessibleVehicle } =
    await getVehicleFileFolders(sp, page)

  if (total === 0) {
    if (!hasAnyAccessibleVehicle) {
      return (
        <EmptyState
          icon={<Lock size={32} />}
          title="Sin acceso a la logística"
          description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
        />
      )
    }

    // Mismo criterio que `/logistica/cadena`: `getLogisticsNavBadges()` es
    // `cache()` y el layout de la sección ya la pidió en este request, así
    // que distinguir "no hay nada en la cadena" de "el filtro no dejó nada"
    // acá no paga una consulta de más.
    const badges = await getLogisticsNavBadges()
    return badges.chain ? (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos con este filtro"
        description="Ajustá los filtros para ver otros vehículos."
      />
    ) : (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos en la cadena"
        description="Cuando entre el primer vehículo a una fase de importación, va a aparecer acá."
      />
    )
  }

  return (
    <>
      <FolderGrid
        items={folders.map((f) => ({
          href: `/logistica/archivos/vehiculo/${f.vehicleId}${buildFilesQueryString(sp)}`,
          label: f.label,
          // Un vehículo sin archivos se muestra igual: descartarlo después de
          // contar dejaría páginas de tres tarjetas y un total que miente.
          caption:
            f.fileCount === 0
              ? 'Sin archivos'
              : `${f.fileCount} archivo${f.fileCount === 1 ? '' : 's'}`,
        }))}
      />
      <PaginationBar
        page={page}
        pageSize={LOGISTICS_LIST_PAGE_SIZE}
        total={total}
        searchParams={sp}
        basePath="/logistica/archivos/carpetas"
      />
    </>
  )
}

async function CarpetasPorTipo({ sp }: { sp: FilterSearchParams }) {
  const types = filterDocumentTypes(await getFilesDocumentTypes(), sp.q)

  if (types.length === 0) {
    return (
      <EmptyState
        icon={<FolderOpen size={32} />}
        title="Sin tipos de documento"
        description="No hay tipos activos con ese nombre. El catálogo se gestiona desde Configuración."
      />
    )
  }

  return (
    <>
      <FolderGrid
        items={types.map((t) => ({
          href: `/logistica/archivos/tipo/${t.id}${buildFilesQueryString(sp)}`,
          label: t.name,
        }))}
      />
      <p className="pt-1 text-[11px] leading-relaxed text-(--color-ink-faint)">
        Las carpetas por tipo no muestran cuántos archivos tienen: contarlos
        sería una consulta sobre todos los documentos del sistema por cada tipo.
        La cifra real aparece dentro de cada carpeta.
      </p>
    </>
  )
}
