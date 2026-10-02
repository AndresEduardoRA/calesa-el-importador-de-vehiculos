import { PageHeader } from '@/components/ui/ui'
import { CatalogosScreen } from '@/features/repuestos/components/catalogos'
import { getPartsCatalogs } from '@/features/repuestos/queries/parts-catalogs'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'

/**
 * Los cinco catálogos de repuestos. Entra todo el que ve la sección
 * (`parts.project.read`, gate del layout); editarlos exige además
 * `parts.catalog.write`. Sin ella la pantalla es de solo lectura: se ve lo
 * cargado, sin ningún control de edición.
 */
export default async function CatalogosPage() {
  const { canWriteCatalog } = await getPartsPermissions()
  const catalogs = await getPartsCatalogs(canWriteCatalog)

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Repuestos"
        title="Catálogos"
        subtitle={
          canWriteCatalog
            ? 'Las listas que usan los repuestos. Un valor desactivado deja de ofrecerse sin borrarse; solo se puede eliminar uno que nada use.'
            : 'Las listas que usan los repuestos, en solo lectura. Para cambiarlas hace falta el permiso «Editar catálogos de repuestos».'
        }
      />
      <CatalogosScreen catalogs={catalogs} canWrite={canWriteCatalog} />
    </div>
  )
}
