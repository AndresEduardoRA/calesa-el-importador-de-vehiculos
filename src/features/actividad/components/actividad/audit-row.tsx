'use client'

import { ChevronRight } from 'lucide-react'
import { cn, initials } from '@/lib/utils'
import { relativeTime } from '@/lib/dates'
import {
  ACTION_LABEL,
  ACTION_TONE,
} from '@/features/actividad/lib/action-labels'
import { changedKeys, summarize } from '@/features/actividad/lib/audit-summary'
import { fieldLabel } from '@/features/actividad/lib/field-labels'
import {
  TargetTableIcon,
  targetTableLabel,
} from '@/features/actividad/lib/target-table-labels'
import type { AuditLogRow } from '@/features/actividad/queries/audit-log'

const TONE_CLASS: Record<'create' | 'update' | 'delete', string> = {
  create: 'badge badge-pine',
  update: 'badge badge-copper',
  delete: 'badge badge-rust',
}

function ActionPill({ row }: { row: AuditLogRow }) {
  const tone = ACTION_TONE[row.action]
  if (tone === 'warn') {
    return (
      <span
        className="badge border-transparent"
        style={{
          background:
            'color-mix(in oklab, var(--viz-status-warn) 14%, var(--color-card-bg))',
          color: 'var(--viz-status-warn)',
        }}
      >
        {ACTION_LABEL[row.action]}
      </span>
    )
  }
  return <span className={TONE_CLASS[tone]}>{ACTION_LABEL[row.action]}</span>
}

export function AuditRow({
  row,
  onClick,
}: {
  row: AuditLogRow
  onClick: () => void
}) {
  const time = new Date(row.created_at)
  const timeLabel = isNaN(time.getTime())
    ? '—'
    : time.toLocaleTimeString('es-BO', {
        timeZone: 'America/La_Paz',
        hour: '2-digit',
        minute: '2-digit',
      })
  const isSystem = row.actor == null
  const keys = changedKeys(row)

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-b border-(--color-line)/60 bg-transparent px-4 py-3 text-left last:border-0 hover:bg-(--color-surface-2) sm:px-5"
    >
      <div className="hidden w-[74px] flex-none sm:block">
        <p className="font-mono text-xs text-(--color-ink)">{timeLabel}</p>
        <p className="mt-0.5 text-[11px] text-(--color-ink-faint)">
          {relativeTime(row.created_at)}
        </p>
      </div>

      <span
        className={cn(
          'flex h-7 w-7 flex-none items-center justify-center rounded-full text-[10.5px] font-semibold',
          isSystem
            ? 'bg-(--color-surface-3) text-(--color-ink-faint)'
            : 'bg-(--color-copper-soft) text-(--color-copper-dark)',
        )}
      >
        {isSystem ? 'SY' : initials(row.actor?.full_name ?? '')}
      </span>

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
          <span className="font-medium">
            {row.actor?.full_name ?? 'Sistema'}
          </span>
          <ActionPill row={row} />
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-(--color-line) bg-(--color-surface) px-2 py-0.5">
            <TargetTableIcon
              table={row.target_table}
              size={12}
              className="flex-none text-(--color-ink-faint)"
            />
            <span className="truncate text-xs text-(--color-ink-soft)">
              {targetTableLabel(row.target_table)}
            </span>
          </span>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1">
          <span className="text-[11.5px] text-(--color-ink-faint)">
            {summarize(row)}
          </span>
          {keys.slice(0, 4).map((k) => (
            <span
              key={k}
              className="rounded bg-(--color-surface-3) px-1.5 py-0.5 font-mono text-[10.5px] text-(--color-ink-soft)"
            >
              {fieldLabel(k)}
            </span>
          ))}
        </p>
      </div>

      <ChevronRight size={16} className="flex-none text-(--color-ink-faint)" />
    </button>
  )
}
