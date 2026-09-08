import Link from 'next/link'
import { FileStack } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { boliviaToday } from '@/lib/dates'
import {
  NewCustomsDeclarationButton,
  CustomsOpenDrawer,
  CustomsTable,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  CUSTOMS_PAGE_SIZE,
  getCustomsDeclarationsListData,
} from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'

export const dynamic = 'force-dynamic'

/**
 * `Declaraciones` (§B.6). Desde G8 el listado es una **tabla** y el detalle es
 * una **página** (`declaraciones/[id]`), no un drawer.
 *
 * ⚠ `?open=<id>` sigue vivo a propósito: lo emiten cuatro productores fuera de
 * esta pantalla y migrarlos es un commit propio, todavía pendiente. Hasta
 * entonces `CustomsOpenDrawer` mantiene el drawer alcanzable para los enlaces
 * ya emitidos. Cuando eso se retire, acá va el mismo `permanentRedirect` que
 * `embarques/page.tsx:42-44` y estas dos props desaparecen.
 */
export default async function DeclaracionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    aforo?: string
    open?: string
    n?: string
  }>
}) {
  const sp = await searchParams
  const permissions = await getLogisticsPermissions()
  const limit = Math.max(CUSTOMS_PAGE_SIZE, Number(sp.n) || CUSTOMS_PAGE_SIZE)

  const [page, catalogs, boardStates] = await Promise.all([
    getCustomsDeclarationsListData({ q: sp.q, aforo: sp.aforo, limit }),
    getLogisticsCatalogs(),
    getBoardPhaseStates(),
  ])

  // Los dos números del subtítulo son derivados y salen del mismo `case` de
  // `logistics_customs_tax_status()` que pinta cada fila, así que no pueden
  // contradecirla. «Vencidas» es vencida Y sin pagar, en todo el alcance —
  // el mismo número que el badge de la sidebar.
  const subtitle = [
    `${page.total} ${page.total === 1 ? 'declaración aduanera' : 'declaraciones aduaneras'}, ordenadas por el plazo de tributos.`,
    page.overdue == null
      ? null
      : page.overdue === 0
        ? 'Ninguna vencida.'
        : `${page.overdue} ${page.overdue === 1 ? 'ya está vencida' : 'ya están vencidas'}.`,
  ]
    .filter((p) => p != null)
    .join(' ')

  const remaining = page.total - page.items.length
  const nextHref = buildMoreHref(sp, limit + CUSTOMS_PAGE_SIZE)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Declaraciones"
        subtitle={subtitle}
        action={
          permissions.canWriteCustoms ? (
            <NewCustomsDeclarationButton brokers={catalogs.contactCompanies} />
          ) : undefined
        }
      />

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

      {page.items.length === 0 ? (
        <EmptyState
          icon={<FileStack size={32} />}
          title="Sin declaraciones"
          description="Ajustá los filtros o creá una nueva declaración."
        />
      ) : (
        <>
          <CustomsTable
            declarations={page.items}
            today={boliviaToday()}
            canWriteCustoms={permissions.canWriteCustoms}
            canWriteExpenses={permissions.canWriteExpenses}
          />
          {remaining > 0 && (
            <div className="flex justify-center">
              <Link href={nextHref} className="btn btn-secondary btn-sm">
                Ver {Math.min(remaining, CUSTOMS_PAGE_SIZE)} más
              </Link>
            </div>
          )}
        </>
      )}

      <CustomsOpenDrawer
        list={page.items}
        canWriteCustoms={permissions.canWriteCustoms}
        brokers={catalogs.contactCompanies}
        documentTypes={catalogs.documentTypes}
        expenseCategories={catalogs.expenseCategories}
        boardStates={boardStates}
        {...(sp.open ? { initialSelectedId: sp.open } : {})}
      />
    </section>
  )
}

/** El «Ver N más» conserva los filtros y solo sube `n`. Es un enlace de
 *  servidor y no un fetch de cliente: la pantalla tiene 6 filas, no hace falta
 *  el aparato de La cadena. */
function buildMoreHref(
  sp: { q?: string; aforo?: string; open?: string },
  next: number,
): string {
  const params = new URLSearchParams()
  if (sp.q) {
    params.set('q', sp.q)
  }
  if (sp.aforo) {
    params.set('aforo', sp.aforo)
  }
  params.set('n', String(next))
  return `/logistica/declaraciones?${params.toString()}`
}
