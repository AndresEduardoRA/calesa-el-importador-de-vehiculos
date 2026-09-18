'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { fmtDate } from '@/lib/dates'
import {
  TRASH_ORIGIN_LABEL,
  daysUntil,
  trashOriginRoute,
} from '@/features/vehiculos/lib/trash'
import type { TrashBatchRow } from '@/features/vehiculos/queries/trash'
import { useRestoreConfirm } from './use-restore-confirm'

const STATUS_LABEL: Record<TrashBatchRow['status'], string> = {
  trashed: 'En la papelera',
  restored: 'Restaurado',
  purged: 'Purgado',
}

const KIND_LABEL: Record<TrashBatchRow['kind'], string> = {
  single: 'Individual',
  bulk: 'Por lotes',
  legacy: 'Legado',
}

export function TrashBatchList({ batches }: { batches: TrashBatchRow[] }) {
  const router = useRouter()
  const { requestRestore, dialog } = useRestoreConfirm()

  async function onRestore(batchId: string) {
    const ok = await requestRestore(batchId)
    if (ok) {
      router.refresh()
    }
  }

  return (
    <div className="space-y-3">
      {dialog}
      {batches.map((batch) => (
        <div
          key={batch.id}
          className="rounded-lg border border-line bg-surface p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm">
                <span
                  className={
                    batch.status === 'trashed'
                      ? 'badge badge-copper'
                      : batch.status === 'restored'
                        ? 'badge badge-pine'
                        : 'badge'
                  }
                >
                  {STATUS_LABEL[batch.status]}
                </span>
                <span className="text-ink-faint">{KIND_LABEL[batch.kind]}</span>
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {batch.created_by_name ?? 'Alguien'} lo mandó a la papelera el{' '}
                {fmtDate(batch.created_at)}
                {batch.status === 'trashed' &&
                  ` · se purga en ${daysUntil(batch.purge_after)} día(s)`}
                {batch.status === 'restored' &&
                  batch.restored_at &&
                  ` · restaurado por ${batch.restored_by_name ?? 'alguien'} el ${fmtDate(batch.restored_at)}`}
              </p>
              {batch.note && (
                <p className="mt-1 text-sm italic text-ink-faint">
                  «{batch.note}»
                </p>
              )}
            </div>
            {batch.status === 'trashed' && (
              <button
                type="button"
                className="btn btn-copper btn-sm"
                onClick={() => void onRestore(batch.id)}
              >
                Restaurar
              </button>
            )}
          </div>

          <ul className="mt-3 divide-y divide-line text-sm">
            {batch.roots.map((root) => (
              <li
                key={`${root.origin}-${root.id}`}
                className="flex items-center justify-between gap-2 py-1.5"
              >
                <span>
                  <span className="mr-2 text-ink-faint">
                    {TRASH_ORIGIN_LABEL[root.origin]}
                  </span>
                  {batch.status === 'trashed' ? (
                    (root.label ?? root.id)
                  ) : (
                    <Link
                      href={trashOriginRoute(root.origin, root.id)}
                      className="underline decoration-dotted"
                    >
                      {root.label ?? root.id}
                    </Link>
                  )}
                  {root.identity && (
                    <span className="ml-2 text-ink-faint">
                      ({root.identity})
                    </span>
                  )}
                </span>
                {root.quotes_count > 0 && (
                  <span className="text-ink-faint">
                    {root.quotes_count} cotización(es)
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
