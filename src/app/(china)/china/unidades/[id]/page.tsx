import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { UnitDocumentsCard } from '@/features/china/components/ficha/documentos'
import { documentRequirementsOf } from '@/features/china/lib/unit-documents'
import {
  UnitDataCard,
  UnitDeleteButton,
  UnitHeader,
  UnitHistoryList,
  UnitMoveCard,
  UnitTransportCard,
} from '@/features/china/components/ficha'
import { getChinaPermissions } from '@/features/china/queries/china-permissions'
import { getChinaUnitDetail } from '@/features/china/queries/china-unit-detail'

export const dynamic = 'force-dynamic'

function first(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null
}

/**
 * La ficha de una unidad China (docs/flujos-por-origen.md §2.7): la cabecera (modelo, cliente, VIN,
 * cotización), la fase con «Avanzar» y lo que pide la próxima, los **documentos** (C5), **el
 * transporte desplegado**, los datos propios y el historial. El gate de entrada es el del layout (`china.unit.read`); acá no se
 * repite, y una unidad que no existe o que no se ve es un 404.
 *
 * **`?returnTo=`** (`@/lib/return-to`): de dónde se llegó, con sus filtros. «Volver» lleva ahí, y sin
 * él a `/china`. Es un `Link` y no `router.back()`: el historial puede tener pasos intermedios.
 */
export default async function UnidadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams

  const permissions = await getChinaPermissions()
  const detail = await getChinaUnitDetail(id, permissions.canWrite)
  if (!detail) {
    notFound()
  }

  const returnTo = sanitizeReturnTo(first(sp[RETURN_TO_PARAM]))
  const current = detail.states.find((s) => s.id === detail.stateId)
  // Borrar sólo se ofrece mientras el historial es el de su alta y la unidad no tiene documentos
  // (la base lo vuelve a exigir, también por los borrados suave, que esta lista no ve).
  const canDelete =
    permissions.canWrite &&
    detail.history.length <= 1 &&
    detail.documents.length === 0

  return (
    <div className="min-w-0 space-y-6">
      <Link
        href={returnTo ?? '/china'}
        className="relative inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) after:absolute after:-inset-4 after:content-[''] hover:text-(--color-copper)"
      >
        <span aria-hidden>←</span> {returnTo ? 'Volver' : 'Unidades'}
      </Link>

      <UnitHeader
        modelLabel={detail.modelLabel}
        catalogVehicleId={detail.catalogVehicleId}
        ordinal={detail.ordinal}
        clientName={detail.clientName}
        clientPhone={detail.clientPhone}
        vin={detail.vin}
        quoteId={detail.quoteId}
        stateName={current?.name ?? null}
        stateColor={current?.color}
        createdAt={detail.createdAt}
      />

      <UnitMoveCard
        unitId={detail.id}
        current={current}
        states={detail.states}
        transitions={detail.transitions}
        requirements={detail.requirements}
        waits={detail.waits}
        facts={{ vin: detail.vin, transport: detail.transport }}
        documents={detail.documents}
        canAdvance={permissions.canAdvance}
      />

      <UnitDocumentsCard
        unitId={detail.id}
        currentStateId={detail.stateId}
        states={detail.states}
        transitions={detail.transitions}
        requirements={documentRequirementsOf(detail.requirements)}
        documentTypes={detail.documentTypes}
        documents={detail.documents}
        canWrite={permissions.canWriteDocuments}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <UnitTransportCard
          unitId={detail.id}
          transport={detail.transport}
          offer={detail.transportOffer}
          canWrite={permissions.canWrite}
        />
        <UnitDataCard
          unitId={detail.id}
          vin={detail.vin}
          clientName={detail.clientName}
          clientPhone={detail.clientPhone}
          notes={detail.notes}
          canWrite={permissions.canWrite}
        />
      </div>

      <UnitHistoryList entries={detail.history} states={detail.states} />

      {canDelete && (
        <div className="flex justify-end">
          <UnitDeleteButton
            unitId={detail.id}
            returnHref={returnTo ?? '/china'}
          />
        </div>
      )}
    </div>
  )
}
