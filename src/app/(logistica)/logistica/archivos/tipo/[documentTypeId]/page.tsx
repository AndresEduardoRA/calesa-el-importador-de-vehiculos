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
  FILES_SORT,
} from '@/features/logistica/lib/files-filters'
import {
  getDocumentTypeFiles,
  getDocumentTypeFolderMeta,
  getFilesDocumentTypes,
} from '@/features/logistica/queries/logistics-files'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Hoja del explorador: todos los archivos de UN tipo de documento, cruzando
 * vehículos.
 *
 * Es la única vista del explorador sin cota natural —un "todos los DUI" puede
 * ser decenas de miles de filas—, así que pagina con `.range()` +
 * `count: 'exact'` desde el primer día (ver `getDocumentTypeFiles`). La RLS de
 * `vehicle_documents` recorta por `can_access_vehicle_logistics()`, así que un
 * asesor ve acá exactamente los archivos de sus vehículos y el total lo refleja.
 *
 * El grupo "Tipo de documento" del panel se oculta: lo fija la ruta, y un
 * control que no puede cambiar nada es ruido.
 */
export default async function DocumentTypeFilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ documentTypeId: string }>
  searchParams: Promise<FilterSearchParams>
}) {
  const { documentTypeId } = await params
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [documentType, documentTypes, data] = await Promise.all([
    getDocumentTypeFolderMeta(documentTypeId),
    getFilesDocumentTypes(),
    getDocumentTypeFiles(documentTypeId, sp, page),
  ])

  if (!documentType) {
    notFound()
  }

  return (
    <section className="section space-y-6">
      <LogisticsBreadcrumb
        segments={[
          { label: 'Logística', href: '/logistica' },
          {
            label: 'Archivos',
            href: `/logistica/archivos${buildFilesQueryString(sp, { por: 'tipo' })}`,
          },
          { label: documentType.name, href: null },
        ]}
      />

      <PageHeader
        title={documentType.name}
        subtitle="Todos los archivos de este tipo, en todos los vehículos a tu alcance."
      />

      <LogisticaSubNav active="archivos" />

      <FilterShell
        storageKey="logistica-archivos"
        searchParam={FILES_FILTER_PARAMS.search}
        searchPlaceholder="Buscar por nombre de archivo…"
        groups={buildFilesFilterGroups(
          { documentTypes },
          { hideTipoGroup: true },
        )}
        sort={FILES_SORT}
      >
        {data.total === 0 ? (
          <EmptyState
            icon={<FileText size={32} />}
            title="Sin archivos de este tipo"
            description="Todavía no se cargó ningún archivo de este tipo, o ninguno coincide con el filtro."
          />
        ) : (
          <>
            <FilesGridClient items={data.items} />
            <PaginationBar
              page={page}
              pageSize={FILES_PAGE_SIZE}
              total={data.total}
              searchParams={sp}
              basePath={`/logistica/archivos/tipo/${documentTypeId}`}
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
