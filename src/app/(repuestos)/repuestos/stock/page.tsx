import { redirect } from 'next/navigation'
import { Package } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { StockScreen } from '@/features/repuestos/components/stock/stock-screen'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'
import { getStockData } from '@/features/repuestos/queries/stock'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Stock»: los sobrantes (repuestos con `surplus_at`, B8). El gate de entrada es el
 * del layout (`parts.project.read`); acá no se repite.
 *
 * Un repuesto llega acá desde el drawer de su proyecto («Pasar a stock», con una
 * nota obligatoria) y sale por **una sola operación —mover el repuesto a otro
 * proyecto—** con dos formas: reasignarlo o venderlo suelto. Las salidas piden
 * `parts.project.write`; los costos ligados (lo que costaron las compras que viajan
 * con el repuesto) se ven **sólo con `parts.cost.read`**.
 */
export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = parsePage(sp['page'])

  const [permissions, data] = await Promise.all([
    getPartsPermissions(),
    getStockData(page),
  ])

  // Una página más allá del final: vuelve a la primera en vez de un vacío engañoso.
  if (page > 1 && data.rows.length === 0 && data.total > 0) {
    redirect('/repuestos/stock')
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        kicker="Repuestos"
        title="Stock"
        subtitle="Los sobrantes: repuestos que ya no van a su proyecto y esperan nuevo destino."
      />

      {data.costsTruncated && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
        >
          Esta página trae más compras de las que se pueden mostrar de una vez:
          el costo ligado puede no incluirlas todas.
        </p>
      )}

      {data.rows.length === 0 ? (
        <EmptyState
          icon={<Package size={32} />}
          title="No hay repuestos en stock"
          description={
            permissions.canWriteProject
              ? 'Un repuesto pasa a stock desde el panel del repuesto, en su proyecto («Pasar a stock»), con una nota que explique por qué sobra.'
              : 'Un repuesto pasa a stock desde el panel del repuesto, en su proyecto, con una nota que explique por qué sobra.'
          }
        />
      ) : (
        <>
          <StockScreen
            rows={data.rows}
            canEdit={permissions.canWriteProject}
            costsShown={data.costsShown}
          />
          <PaginationBar
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            searchParams={sp}
            basePath="/repuestos/stock"
          />
        </>
      )}
    </div>
  )
}
