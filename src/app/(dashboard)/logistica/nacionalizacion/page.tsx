import { FileStack } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import {
  LogisticaSubNav,
  NewCustomsDeclarationButton,
  CustomsListClient,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getCustomsDeclarationsListData } from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'

export const dynamic = 'force-dynamic'

export default async function NacionalizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; aforo?: string; open?: string }>
}) {
  const sp = await searchParams
  const permissions = await getLogisticsPermissions()

  const [list, catalogs, boardStates] = await Promise.all([
    getCustomsDeclarationsListData({ q: sp.q, aforo: sp.aforo }),
    getLogisticsCatalogs(),
    getBoardPhaseStates(),
  ])

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Nacionalización: declaraciones aduaneras (DUI) y los vehículos que ampara cada una."
        action={
          permissions.canWriteCustoms ? (
            <NewCustomsDeclarationButton brokers={catalogs.contactCompanies} />
          ) : undefined
        }
      />

      <LogisticaSubNav active="nacionalizacion" />

      <FilterBar
        placeholder="Buscar por número de DUI…"
        extraFilters={[
          {
            param: 'aforo',
            label: 'Canal de aforo',
            options: [
              { value: 'green', label: 'Verde' },
              { value: 'yellow', label: 'Amarillo' },
              { value: 'red', label: 'Rojo' },
            ],
          },
        ]}
      />

      {list.length === 0 ? (
        <EmptyState
          icon={<FileStack size={32} />}
          title="Sin declaraciones"
          description="Ajustá los filtros o creá una nueva declaración."
        />
      ) : (
        <CustomsListClient
          list={list}
          canWriteCustoms={permissions.canWriteCustoms}
          brokers={catalogs.contactCompanies}
          documentTypes={catalogs.documentTypes}
          expenseCategories={catalogs.expenseCategories}
          boardStates={boardStates}
          initialSelectedId={sp.open}
        />
      )}
    </section>
  )
}
