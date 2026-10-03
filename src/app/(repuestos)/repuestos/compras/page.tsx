import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { ComprasScreen } from '@/features/repuestos/components/compras/compras-screen'
import { getComprasData } from '@/features/repuestos/queries/compras'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Compras»: la hoja «compras realizadas», agrupada por vehículo, con el total por
 * moneda. **Es una pantalla de costos**: sin `parts.cost.read` es un `notFound()`
 * (el layout sólo pide `parts.project.read`, y eso no alcanza), y la query ni
 * siquiera se llama. Escribir pide además `parts.cost.write`.
 */
export default async function ComprasPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const permissions = await getPartsPermissions()
  if (!permissions.canReadCosts) {
    notFound()
  }

  const sp = await searchParams
  const page = parsePage(sp['page'])
  const data = await getComprasData(page)

  // Una página más allá del final: vuelve a la primera en vez de un vacío engañoso.
  if (page > 1 && data.groups.length === 0 && data.total > 0) {
    redirect('/repuestos/compras')
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        kicker="Repuestos"
        title="Compras"
        subtitle="Lo que se pagó por los repuestos de cada vehículo, moneda por moneda."
      />

      {data.truncated && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
        >
          Esta página trae más compras de las que se pueden mostrar de una vez:
          los totales pueden no incluirlas todas.
        </p>
      )}

      {data.groups.length === 0 ? (
        <div className="card px-4 py-6 text-center text-[13px] text-(--color-ink-soft)">
          Todavía no hay compras registradas. Se registran desde la sección
          «Compras y pagos» del proyecto de cada vehículo.
        </div>
      ) : (
        <>
          <ComprasScreen data={data} canWrite={permissions.canWriteCosts} />
          <PaginationBar
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            searchParams={sp}
            basePath="/repuestos/compras"
          />
        </>
      )}
    </div>
  )
}
