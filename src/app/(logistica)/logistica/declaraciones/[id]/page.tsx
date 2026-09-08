import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { boliviaToday, fmtDate } from '@/lib/dates'
import { CustomsDetailClient } from '@/features/logistica/components/customs-page'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getCustomsDeclarationDetail } from '@/features/logistica/queries/customs'
import { getDeclarationTaxStatus } from '@/features/logistica/queries/customs-tax-status'
import { getCustomsVehiclesReadiness } from '@/features/logistica/queries/customs-vehicle-readiness'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'

export const dynamic = 'force-dynamic'

/**
 * La declaración aduanera como **página** (§B.6), no como drawer. Lo que gana
 * con el cambio no es solo la URL: el detalle se resuelve en el servidor en
 * vez de pedirse desde el browser al abrir, y las operaciones masivas quedan
 * sobre una tabla con selección en vez de dentro de una pestaña. Mismo
 * reparto que dejó G7 para embarques.
 *
 * El gate NO se repite acá: `(logistica)/layout.tsx` ya hace `notFound()` para
 * cualquier perspectiva que no sea admin/owner, y cubre todo el route group.
 *
 * El recorte por asesor tampoco se replica: la RLS de `customs_declarations`
 * decide qué declaraciones se ven y la de `customs_declaration_vehicles`
 * (`can_access_vehicle_logistics`) qué filas trae el detalle. Un vehículo que
 * el caller no puede ver no llega a la tabla, así que tampoco puede
 * seleccionarse, ni entrar en el lote, ni sumar al monto de tributos (§E.3).
 */
export default async function DeclaracionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const permissions = await getLogisticsPermissions()

  const [declaration, catalogs, boardStates] = await Promise.all([
    getCustomsDeclarationDetail(id),
    getLogisticsCatalogs(),
    getBoardPhaseStates(),
  ])
  if (!declaration) {
    notFound()
  }

  // Dependen del detalle (necesitan sus vehículos), así que no pueden ir en el
  // `Promise.all` de arriba. Sus `.in()` van acotados a los vehículos de esta
  // declaración, que ya es un conjunto chico y cerrado.
  const [tax, readiness] = await Promise.all([
    getDeclarationTaxStatus(declaration.id, declaration.taxDueDate),
    getCustomsVehiclesReadiness(
      declaration.vehicles.map((v) => ({
        vehicleId: v.vehicleId,
        currentStateId: v.currentStateId,
      })),
      boardStates,
    ),
  ])

  const subtitle = [
    'Declaración aduanera',
    declaration.brokerName,
    declaration.customsWarehouse,
    declaration.taxDueDate
      ? `Plazo de tributos ${fmtDate(declaration.taxDueDate)}`
      : null,
  ]
    .filter((p) => p != null && p !== '')
    .join(' · ')

  return (
    <section className="section space-y-5">
      <MarkVisited kind="customs" id={declaration.id} />
      <BackLink href="/logistica/declaraciones" label="Declaraciones" />
      <PageHeader
        title={declaration.duiNumber ?? 'Declaración sin número'}
        subtitle={subtitle}
      />
      <CustomsDetailClient
        declaration={declaration}
        tax={tax}
        readiness={readiness}
        today={boliviaToday()}
        canWriteCustoms={permissions.canWriteCustoms}
        canWriteExpenses={permissions.canWriteExpenses}
        canWriteDocuments={permissions.canWriteDocuments}
        contactCompanies={catalogs.contactCompanies}
        documentTypes={catalogs.documentTypes}
        expenseCategories={catalogs.expenseCategories}
        boardStates={boardStates}
      />
    </section>
  )
}
