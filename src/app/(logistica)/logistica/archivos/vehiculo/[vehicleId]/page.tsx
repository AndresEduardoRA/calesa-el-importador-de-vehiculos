import { notFound } from 'next/navigation'
import { FileText } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  FilesGridClient,
  LogisticaSubNav,
  LogisticsBreadcrumb,
} from '@/features/logistica/components'
import {
  buildFilesFilterGroups,
  buildFilesQueryString,
  FILES_FILTER_PARAMS,
  FILES_PAGE_SIZE,
} from '@/features/logistica/lib/files-filters'
import {
  getFilesDocumentTypes,
  getVehicleFileFolderMeta,
  getVehicleFiles,
} from '@/features/logistica/queries/logistics-files'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Hoja del explorador: los archivos de UN vehículo, agrupados por tipo de
 * documento.
 *
 * El alcance lo decide `getVehicleFiles`, que comprueba
 * `can_access_vehicle_logistics` antes de leer y devuelve `null`: un vehículo
 * fuera del alcance del asesor responde igual que uno inexistente, para no
 * filtrar qué vehículos existen. `getVehicleFileFolderMeta` NO sirve como gate
 * —la RLS de `vehicles` es "leer todos autenticado"—, solo aporta el título.
 *
 * Esta hoja no ofrece selector de orden: el orden lo fija la agrupación por
 * tipo, que es la forma de la página y no una preferencia (ver
 * `getVehicleFiles`).
 */
export default async function VehicleFilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ vehicleId: string }>
  searchParams: Promise<FilterSearchParams>
}) {
  const { vehicleId } = await params
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [vehicle, documentTypes, data] = await Promise.all([
    getVehicleFileFolderMeta(vehicleId),
    getFilesDocumentTypes(),
    getVehicleFiles(vehicleId, sp, page),
  ])

  if (!vehicle || !data) {
    notFound()
  }

  const title = `${vehicle.lot} — ${vehicle.name}`

  return (
    <section className="section space-y-6">
      <LogisticsBreadcrumb
        segments={[
          { label: 'Logística', href: '/logistica' },
          {
            label: 'Archivos',
            href: `/logistica/archivos${buildFilesQueryString(sp)}`,
          },
          { label: title, href: null },
        ]}
      />

      <PageHeader
        title={title}
        subtitle="Documentos cargados para este vehículo."
      />

      <LogisticaSubNav active="archivos" />

      <FilterShell
        storageKey="logistica-archivos"
        searchParam={FILES_FILTER_PARAMS.search}
        searchPlaceholder="Buscar por nombre de archivo…"
        groups={buildFilesFilterGroups({ documentTypes })}
      >
        {data.total === 0 ? (
          <EmptyState
            icon={<FileText size={32} />}
            title="Sin archivos"
            description="Este vehículo todavía no tiene documentos cargados, o ninguno coincide con el filtro."
          />
        ) : (
          <>
            <FilesGridClient items={data.items} groupByType />
            <PaginationBar
              page={page}
              pageSize={FILES_PAGE_SIZE}
              total={data.total}
              searchParams={sp}
              basePath={`/logistica/archivos/vehiculo/${vehicleId}`}
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
