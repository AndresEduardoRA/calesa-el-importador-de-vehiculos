'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowRight, Braces, Copy } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { fmtDateTime } from '@/lib/dates'
import { cn, initials } from '@/lib/utils'
import {
  ACTION_LABEL,
  ACTION_TONE,
} from '@/features/actividad/lib/action-labels'
import { changedKeys } from '@/features/actividad/lib/audit-summary'
import { fieldLabel } from '@/features/actividad/lib/field-labels'
import {
  describeLiftedWaits,
  liftCauseLabel,
} from '@/features/actividad/lib/flow-wait-lift'
import {
  TargetTableIcon,
  targetRecordRoute,
  targetTableLabel,
} from '@/features/actividad/lib/target-table-labels'
import type { AuditLogRow } from '@/features/actividad/queries/audit-log'

const TONE_CLASS: Record<'create' | 'update' | 'delete', string> = {
  create: 'badge badge-pine',
  update: 'badge badge-copper',
  delete: 'badge badge-rust',
}

function formatValue(v: unknown): string {
  if (v == null) {
    return '—'
  }
  if (typeof v === 'boolean') {
    return v ? 'Sí' : 'No'
  }
  if (typeof v === 'string' || typeof v === 'number') {
    return String(v)
  }
  return JSON.stringify(v)
}

/**
 * Un valor de «Datos del registro». Casi todo sale tal cual (`formatValue`); la fila `flow_wait_lifted`
 * (H10) lleva una causa y una lista de esperas que, crudas, serían un JSON: se pasan a español, una línea
 * por espera.
 */
function formatEntry(action: string, k: string, v: unknown): string[] {
  if (action === 'flow_wait_lifted') {
    if (k === 'cause') {
      return [liftCauseLabel(v)]
    }
    if (k === 'waits') {
      const lines = describeLiftedWaits(v)
      if (lines) {
        return lines
      }
    }
  }
  return [formatValue(v)]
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

async function copyText(text: string, okMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(okMessage)
  } catch {
    toast.error('No se pudo copiar')
  }
}

function ChangesCard({ row }: { row: AuditLogRow }) {
  const keys = changedKeys(row)

  // Update con diff real: antes/después campo por campo.
  if (row.old_data && row.new_data && keys.length > 0) {
    return (
      <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg)">
        <div className="flex items-center justify-between gap-2 border-b border-(--color-line) px-4 py-3">
          <p className="kicker">Cambios</p>
          <span className="rounded-full bg-(--color-surface-3) px-2.5 py-0.5 font-mono text-[11px] text-(--color-ink-soft)">
            {keys.length} {keys.length === 1 ? 'campo' : 'campos'}
          </span>
        </div>
        {keys.map((k) => (
          <div
            key={k}
            className="border-b border-(--color-line)/60 px-4 py-3 last:border-0"
          >
            <p className="mb-1.5 font-mono text-[11.5px] text-(--color-ink-soft)">
              {fieldLabel(k)}
            </p>
            <div className="flex items-stretch gap-2">
              <div className="min-w-0 flex-1 rounded-lg border border-(--color-rust)/25 bg-(--color-rust-soft) px-2.5 py-1.5">
                <p className="text-[10px] font-semibold tracking-wide text-(--color-rust-ink) uppercase">
                  Antes
                </p>
                <p className="mt-0.5 text-xs break-words text-(--color-rust-ink)">
                  {formatValue(row.old_data?.[k])}
                </p>
              </div>
              <ArrowRight
                size={14}
                className="flex-none self-center text-(--color-ink-faint)"
              />
              <div className="min-w-0 flex-1 rounded-lg border border-(--color-pine-ink)/25 bg-(--color-pine-soft) px-2.5 py-1.5">
                <p className="text-[10px] font-semibold tracking-wide text-(--color-pine-ink) uppercase">
                  Después
                </p>
                <p className="mt-0.5 text-xs break-words text-(--color-pine-ink)">
                  {formatValue(row.new_data?.[k])}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  // Creación (sin old_data) o borrado (sin new_data): un solo lado, sin
  // columnas antes/después — no hay nada real que comparar.
  const data = row.new_data ?? row.old_data
  const title = row.new_data == null ? 'Datos eliminados' : 'Datos del registro'
  const entries = data ? Object.entries(data) : []

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg)">
      <div className="border-b border-(--color-line) px-4 py-3">
        <p className="kicker">{title}</p>
      </div>
      {entries.length === 0 ? (
        <p className="px-4 py-3 text-sm text-(--color-ink-faint)">
          Sin datos adicionales.
        </p>
      ) : (
        entries.map(([k, v]) => (
          <div
            key={k}
            className="flex items-start justify-between gap-3 border-b border-(--color-line)/60 px-4 py-2.5 last:border-0"
          >
            <p className="font-mono text-[11.5px] text-(--color-ink-soft)">
              {fieldLabel(k)}
            </p>
            <div className="min-w-0 max-w-[60%] space-y-1 break-words text-right text-xs text-(--color-ink)">
              {formatEntry(row.action, k, v).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

function DrawerBody({ row }: { row: AuditLogRow }) {
  const route = targetRecordRoute(row.target_table, row.target_id)
  const isSystem = row.actor == null

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-(--color-line) bg-(--color-card-bg) p-4">
        <p className="kicker mb-3">Registro afectado</p>
        <div className="flex items-center gap-3">
          <div className="flex h-10.5 w-10.5 flex-none items-center justify-center rounded-[11px] bg-(--color-copper-soft)">
            <TargetTableIcon
              table={row.target_table}
              size={18}
              className="text-(--color-copper-dark)"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
              {targetTableLabel(row.target_table)}
            </p>
            <p className="mt-0.5 truncate text-sm font-medium">
              {row.target_id ?? '—'}
            </p>
          </div>
        </div>
        {route && (
          <Link
            href={route}
            className="btn btn-copper mt-3.5 flex w-full items-center justify-center gap-2"
          >
            Ir al registro
            <ArrowRight size={15} />
          </Link>
        )}
      </div>

      <ChangesCard row={row} />

      <div className="flex items-center gap-3 rounded-2xl border border-(--color-line) bg-(--color-card-bg) p-3.5">
        <span
          className={cn(
            'flex h-8 w-8 flex-none items-center justify-center rounded-full text-[11px] font-semibold',
            isSystem
              ? 'bg-(--color-surface-3) text-(--color-ink-faint)'
              : 'bg-(--color-copper-soft) text-(--color-copper-dark)',
          )}
        >
          {isSystem ? 'SY' : initials(row.actor?.full_name ?? '')}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium">
            {row.actor?.full_name ?? 'Sistema'}
          </p>
          <p className="mt-0.5 text-xs text-(--color-ink-faint)">
            {isSystem
              ? 'Proceso automático · sin sesión'
              : 'Desde el panel · sesión web'}
          </p>
        </div>
      </div>
    </div>
  )
}

export function AuditDetailDrawer({
  row,
  onClose,
}: {
  row: AuditLogRow | null
  onClose: () => void
}) {
  // Evita que el contenido se vacíe durante los ~300ms de animación de
  // cierre del Drawer (row pasa a null antes de que termine de desmontar).
  // Ajuste durante el render, no en un efecto — mismo patrón que
  // `EventQuickDrawer` para `trackedEventId`.
  const [last, setLast] = useState(row)
  if (row && row !== last) {
    setLast(row)
  }

  const shown = row ?? last

  const footer = shown ? (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() =>
          copyText(shown.target_id ?? String(shown.id), 'ID copiado')
        }
        className="btn btn-secondary flex-1"
      >
        <Copy size={14} />
        Copiar ID
      </button>
      <button
        type="button"
        onClick={() =>
          copyText(
            JSON.stringify(
              {
                action: shown.action,
                target_table: shown.target_table,
                target_id: shown.target_id,
                old_data: shown.old_data,
                new_data: shown.new_data,
                created_at: shown.created_at,
              },
              null,
              2,
            ),
            'JSON copiado',
          )
        }
        className="btn btn-secondary flex-1"
      >
        <Braces size={14} />
        Copiar JSON
      </button>
    </div>
  ) : undefined

  return (
    <Drawer
      open={row != null}
      onClose={onClose}
      title={shown ? targetTableLabel(shown.target_table) : 'Movimiento'}
      side="right"
      size="md"
      footer={footer}
    >
      {shown && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <ActionPill row={shown} />
            <span className="font-mono text-xs text-(--color-ink-faint)">
              {fmtDateTime(shown.created_at)}
            </span>
          </div>
          <DrawerBody row={shown} />
        </>
      )}
    </Drawer>
  )
}
