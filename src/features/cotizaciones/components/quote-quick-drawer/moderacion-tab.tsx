'use client'

import { Flag, RotateCcw, ShieldX, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { ConfirmAction } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'

/**
 * Reportes recibidos y acciones de moderación. La tab solo se monta cuando hay
 * algo que mostrar (reportes, cotización inválida, o el usuario puede gestionar).
 */
export function ModeracionTab({
  status,
  reportsCount,
  reportReason,
  reportedAtLabel,
  reporterName,
  canReport,
  canManage,
  canDelete,
  onOpenReport,
  onConfirm,
}: {
  status: string
  reportsCount: number
  reportReason: string | null
  reportedAtLabel: string | null
  reporterName: string | null
  canReport: boolean
  canManage: boolean
  canDelete: boolean
  onOpenReport: () => void
  onConfirm: (action: ConfirmAction) => void
}) {
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Reportes</h3>
        {reportsCount > 0 ? (
          <>
            <p className="text-sm text-(--color-ink-soft)">
              {reportsCount} reporte(s)
              {reportedAtLabel ? ` · último: ${reportedAtLabel}` : ''}
              {reporterName ? ` · por: ${reporterName}` : ''}
            </p>
            {reportReason && <p className="mt-1 text-sm">{reportReason}</p>}
          </>
        ) : status === 'invalid' ? (
          <p className="text-sm text-(--color-ink-soft)">
            Cotización marcada como inválida.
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
    </div>
  )
}
