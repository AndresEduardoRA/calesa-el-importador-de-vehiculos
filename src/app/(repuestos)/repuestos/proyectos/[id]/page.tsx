import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { ProjectQuotesFallback } from '@/features/repuestos/components/cotizador/project-quotes-fallback'
import { ProjectQuotesLoader } from '@/features/repuestos/components/cotizador/project-quotes-loader'
import { ProjectCostsFallback } from '@/features/repuestos/components/costos/project-costs-fallback'
import { ProjectCostsLoader } from '@/features/repuestos/components/costos/project-costs-loader'
import { ProjectHeader } from '@/features/repuestos/components/proyecto/project-header'
import { ProjectStatusPanel } from '@/features/repuestos/components/proyecto/project-status-panel'
import { ProjectWorkspace } from '@/features/repuestos/components/proyecto/project-workspace'
import { VehicleArrivalCard } from '@/features/repuestos/components/proyecto/vehicle-arrival-card'
import { deriveProjectStatus } from '@/features/repuestos/lib/project-status'
import { getItemTimeline } from '@/features/repuestos/queries/item-timeline'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'
import { getProjectDetail } from '@/features/repuestos/queries/project-detail'

export const dynamic = 'force-dynamic'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function first(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null
}

/**
 * El detalle de un proyecto de repuestos: la cabecera (vehículo y cliente), su
 * estado derivado, la hoja editable de sus repuestos y el drawer de un repuesto
 * (`?item=`). El gate de entrada es el del layout (`parts.project.read`); acá no
 * se repite, y un proyecto que no existe o que no se ve es un 404.
 *
 * **`?returnTo=`** (`@/lib/return-to`): de dónde se llegó, con sus filtros. «Volver»
 * lleva ahí, y sin él a `/repuestos`. Es un `Link` y no `router.back()`: el
 * historial puede tener pasos intermedios (el drawer abre y cierra entradas).
 */
export default async function ProyectoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams

  const [detail, permissions] = await Promise.all([
    getProjectDetail(id),
    getPartsPermissions(),
  ])
  if (!detail) {
    notFound()
  }

  const returnTo = sanitizeReturnTo(first(sp[RETURN_TO_PARAM]))
  // `?resaltar=id,id`: los repuestos que acaba de crear aceptar una cotización.
  const highlightIds = (first(sp['resaltar']) ?? '')
    .split(',')
    .filter((id) => UUID_RE.test(id))
    .filter((id) => detail.items.some((i) => i.id === id))
  const itemParam = first(sp['item'])
  const openItem = itemParam
    ? detail.items.find((i) => i.id === itemParam)
    : undefined
  const timeline = openItem ? await getItemTimeline(openItem) : null

  // Un repuesto en stock (B8) sale del trabajo del proyecto: no cuenta en sus fases
  // ni en «Completo» (si no, un sobrante en una fase intermedia lo tendría
  // incompleto para siempre).
  const workItems = detail.items.filter((i) => i.surplusAt == null)
  const status = deriveProjectStatus({
    items: workItems,
    phases: detail.states,
    closedAt: detail.closedAt,
  })
  const stockCount = detail.items.length - workItems.length

  return (
    <div className="min-w-0 space-y-6">
      <Link
        href={returnTo ?? '/repuestos'}
        className="relative inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) after:absolute after:-inset-4 after:content-[''] hover:text-(--color-copper)"
      >
        <span aria-hidden>←</span> {returnTo ? 'Volver' : 'Pedidos'}
      </Link>

      <ProjectHeader detail={detail} canEdit={permissions.canWriteProject} />

      <ProjectStatusPanel status={status} stockCount={stockCount} />

      {detail.arrival && (
        <VehicleArrivalCard
          projectId={detail.id}
          arrival={detail.arrival}
          vehicleMode={detail.vehicle.mode}
          canEdit={permissions.canWriteProject}
        />
      )}

      {detail.itemsTruncated && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
        >
          Este proyecto tiene más repuestos de los que se pueden mostrar de una
          vez.
        </p>
      )}

      {highlightIds.length > 0 && (
        <p
          role="status"
          data-testid="highlight-note"
          className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-(--color-copper)/40 bg-(--color-copper)/10 px-3 py-2 text-[13px] text-(--color-ink)"
        >
          <span>
            {highlightIds.length === 1
              ? 'Se creó 1 repuesto desde la cotización: está resaltado en la hoja.'
              : `Se crearon ${highlightIds.length} repuestos desde la cotización: están resaltados en la hoja.`}
          </span>
          <Link
            href={`/repuestos/proyectos/${detail.id}`}
            className="font-medium text-(--color-copper-ink) hover:underline"
          >
            Quitar el resaltado
          </Link>
        </p>
      )}

      <ProjectWorkspace
        projectId={detail.id}
        items={detail.items}
        states={detail.states}
        transitions={detail.transitions}
        options={detail.options}
        documents={detail.documents}
        documentRequirements={detail.documentRequirements}
        blockingFieldKeysByState={detail.blockingFieldKeysByState}
        vehicleContainer={detail.vehicleContainer}
        outOfRuleByItem={detail.outOfRuleByItem ?? {}}
        waits={detail.waits}
        documentTypes={detail.documentTypes}
        canEdit={permissions.canWriteProject}
        canAdvance={permissions.canAdvanceItems}
        vehicleLinked={detail.vehicleId != null || detail.chinaUnitId != null}
        canWriteDocuments={permissions.canWriteDocuments}
        timeline={timeline}
        returnHref={returnTo}
        highlightIds={highlightIds}
      />

      {/* Las cotizaciones (B10) llevan costos: la sección sólo se monta con quien las
          puede leer (`parts.quote.write` o `parts.cost.read`); el límite real es la RLS de
          las dos tablas, no esto. Llegan por streaming, como los costos. */}
      {(permissions.canQuote || permissions.canReadCosts) && (
        <Suspense fallback={<ProjectQuotesFallback />}>
          <ProjectQuotesLoader
            projectId={detail.id}
            canQuote={permissions.canQuote}
            projectClosed={detail.closedAt != null}
          />
        </Suspense>
      )}

      {/* Los costos (B7) llegan por streaming: la hoja no espera a las compras, los pagos
          y el margen. Sin `parts.cost.read` la sección ni se monta ni se piden sus datos; el
          límite real es la base (RLS de las dos tablas y `part_projects_margin`), no esto. */}
      {permissions.canReadCosts && (
        <Suspense fallback={<ProjectCostsFallback />}>
          <ProjectCostsLoader
            projectId={detail.id}
            itemOptions={detail.items.map((item) => ({
              value: item.id,
              label: String(item.values.description),
            }))}
            canWrite={permissions.canWriteCosts}
          />
        </Suspense>
      )}
    </div>
  )
}
