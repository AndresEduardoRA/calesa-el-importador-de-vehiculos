'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ExternalLink,
  Flag,
  Loader2,
  RotateCcw,
  ShieldX,
  Trash2,
} from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { relativeTime } from '@/lib/utils'
import { deleteQuoteReport } from '@/features/cotizaciones/actions'
import {
  fetchQuoteReports,
  type QuoteReportRow,
} from '@/features/cotizaciones/queries/quote-reports.client'
import type { ConfirmAction } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'

/**
 * Reportes recibidos y acciones de moderación. La tab solo se monta cuando hay
 * algo que mostrar (reportes, cotización inválida, o el usuario puede gestionar).
 *
 * La lista abarca todas las cotizaciones del mismo vehículo, porque el listado
 * las colapsa en una sola card: un reporte del grupo puede no ser de la
 * cotización abierta, y por eso cada fila dice a cuál pertenece. El total sale
 * de `reportsCount` (autoritativo) y no del largo de la lista: la RLS solo deja
 * ver todos los reportes a admin/owner, al resto solo los propios.
 */
export function ModeracionTab({
  quoteId,
  vehicleId,
  status,
  reportsCount,
  canReport,
  canManage,
  canDelete,
  onOpenReport,
  onConfirm,
}: {
  quoteId: string
  vehicleId: string | null
  status: string
  reportsCount: number
  canReport: boolean
  canManage: boolean
  canDelete: boolean
  onOpenReport: () => void
  onConfirm: (action: ConfirmAction) => void
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [reports, setReports] = useState<QuoteReportRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let canceled = false
    fetchQuoteReports({ quoteId, vehicleId }).then((rows) => {
      if (!canceled) {
        setReports(rows)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [quoteId, vehicleId])

  async function handleDelete(report: QuoteReportRow) {
    const ok = await confirm(
      'Se descartará este reporte de forma permanente.',
      { title: 'Descartar reporte', confirmLabel: 'Descartar' },
    )
    if (!ok) {
      return
    }
    setDeletingId(report.id)
    const res = await deleteQuoteReport(report.id)
    setDeletingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setReports((prev) => prev.filter((r) => r.id !== report.id))
    toast.success('Reporte descartado')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">
          Reportes
          {reportsCount > 0 && (
            <span className="ml-1.5 text-sm font-normal text-(--color-ink-soft)">
              ({reportsCount})
            </span>
          )}
        </h3>

        {!loaded ? (
          <Loader2
            size={16}
            className="animate-spin text-(--color-ink-faint)"
          />
        ) : reports.length > 0 ? (
          <ul className="divide-y divide-(--color-line)">
            {reports.map((report) => {
              const reporterName =
                report.reporter?.full_name ?? report.reporter?.handle ?? null
              const isOtherQuote = report.quote_id !== quoteId
              const quoteLabel =
                report.quote?.title ??
                report.quote?.vehicle?.name ??
                'Sin título'

              return (
                <li key={report.id} className="flex gap-2 py-2 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      {report.reason || (
                        <span className="text-(--color-ink-faint) italic">
                          Sin motivo
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                      {relativeTime(report.created_at)}
                      {reporterName ? ` · ${reporterName}` : ''}
                    </p>

                    {/* Solo cuando el reporte es de otra cotización del grupo:
                        para la abierta, decirlo sería redundante. */}
                    {isOtherQuote && (
                      <Link
                        href={`/cotizaciones?quote=${report.quote_id}`}
                        className="mt-1 inline-flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
                      >
                        <ExternalLink size={11} />
                        {quoteLabel}
                        {report.quote?.vehicle?.lot
                          ? ` · Lote ${report.quote.vehicle.lot}`
                          : ''}
                      </Link>
                    )}
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDelete(report)}
                      disabled={deletingId === report.id}
                      title="Descartar reporte"
                      aria-label="Descartar reporte"
                      className="btn btn-ghost btn-icon shrink-0 text-(--color-rust)"
                    >
                      {deletingId === report.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Trash2 size={14} />
                      )}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : status === 'invalid' ? (
          <p className="text-sm text-(--color-ink-soft)">
            Cotización marcada como inválida.
          </p>
        ) : reportsCount > 0 ? (
          // Hay reportes, pero la RLS no deja ver los de otros.
          <p className="text-sm text-(--color-ink-soft)">
            {reportsCount} reporte(s). No tienes permiso para ver el detalle.
          </p>
        ) : (
          <p className="text-sm text-(--color-ink-faint)">
            Sin reportes. Todo en orden.
          </p>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        {canReport && status !== 'invalid' && (
          <button
            type="button"
            onClick={onOpenReport}
            className="btn btn-ghost btn-sm gap-1"
          >
            <Flag size={14} /> Reportar
          </button>
        )}

        {canManage && status !== 'invalid' && (
          <button
            type="button"
            onClick={() => onConfirm('invalidate')}
            className="btn btn-ghost btn-sm gap-1"
          >
            <ShieldX size={14} /> Invalidar
          </button>
        )}

        {canManage && status === 'invalid' && (
          <button
            type="button"
            onClick={() => onConfirm('reactivate')}
            className="btn btn-ghost btn-sm gap-1"
          >
            <RotateCcw size={14} /> Reactivar
          </button>
        )}

        {canDelete && (
          <button
            type="button"
            onClick={() => onConfirm('delete')}
            className="btn btn-ghost btn-sm gap-1 text-(--color-rust)"
          >
            <Trash2 size={14} /> Eliminar
          </button>
        )}
      </div>

      {dialog}
    </div>
  )
}
