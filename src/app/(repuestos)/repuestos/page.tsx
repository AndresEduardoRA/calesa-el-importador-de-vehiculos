import { PageHeader } from '@/components/ui/ui'
import { PedidosEmptyState } from '@/features/repuestos/components/pedidos/pedidos-empty-state'
import { countLoadedCatalogs } from '@/features/repuestos/lib/catalog-entries'
import { getPartsCatalogs } from '@/features/repuestos/queries/parts-catalogs'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'

/**
 * «Pedidos»: la hoja principal de repuestos. En B1 todavía no existen los
 * pedidos (llegan con los proyectos y los ítems), así que esta página es el
 * estado vacío con su guía. El gate de entrada es el del layout
 * (`parts.project.read`); acá no se repite.
 */
export default async function RepuestosPage() {
  const permissions = await getPartsPermissions()
  const catalogs = await getPartsCatalogs(false)

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Repuestos"
        title="Pedidos"
        subtitle="Los repuestos de cada vehículo, fase por fase."
      />
      <PedidosEmptyState
        permissions={permissions}
        loadedCatalogs={countLoadedCatalogs(catalogs)}
      />
    </div>
  )
}
