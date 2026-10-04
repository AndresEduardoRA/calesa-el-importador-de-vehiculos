import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { DocumentTypesScreen } from '@/features/china/components/tipos-de-documento'
import { getChinaPermissions } from '@/features/china/queries/china-permissions'
import { getDocumentTypeCatalog } from '@/features/china/queries/document-types'

export const dynamic = 'force-dynamic'

/**
 * «Tipos de documento»: el catálogo propio de las unidades China (docs/flujos-por-origen.md §2.6,
 * §2.7; decisión #6 de §14). Entra quien tiene `china.catalog.write` (el layout ya exigió
 * `china.unit.read`); quien no, ve un 404 como en cualquier ruta de la sección que no le toca.
 */
export default async function TiposDeDocumentoPage() {
  const { canWriteCatalog } = await getChinaPermissions()
  if (!canWriteCatalog) {
    notFound()
  }
  const catalog = await getDocumentTypeCatalog(canWriteCatalog)

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="China"
        title="Tipos de documento"
        subtitle="Un tipo desactivado deja de ofrecerse sin borrarse; solo se puede eliminar uno que ninguna unidad ni ninguna fase use."
      />
      <DocumentTypesScreen catalog={catalog} canWrite={canWriteCatalog} />
    </div>
  )
}
