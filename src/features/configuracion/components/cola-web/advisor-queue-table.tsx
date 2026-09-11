import { TriangleAlert } from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/table'
import { initials } from '@/lib/utils'
import { fmtDate, relativeTime } from '@/lib/dates'
import type { AdvisorQueueRow } from '@/features/configuracion/queries/cola-web'

function estadoBadge(row: AdvisorQueueRow) {
  if (!row.hasQueueRow) {
    return <span className="badge badge-rust">Sin fila en la cola</span>
  }
  if (!row.isEnabled) {
    return <span className="badge badge-rust">Deshabilitado</span>
  }
  if (!row.isAvailable) {
    return <span className="badge badge-copper">Pausado</span>
  }
  return <span className="badge badge-pine">En la rueda</span>
}

function EstadoCell({ row }: { row: AdvisorQueueRow }) {
  const missingWhatsapp =
    row.isEnabled === true && row.hasPublicWhatsapp === false
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {estadoBadge(row)}
      {missingWhatsapp && (
        <span
          title="Habilitado pero sin WhatsApp público: nunca recibe un turno."
          className="inline-flex items-center gap-1 text-[11px] text-(--color-rust-ink)"
        >
          <TriangleAlert size={12} /> sin WhatsApp
        </span>
      )}
    </div>
  )
}

function PersonaCell({ row }: { row: AdvisorQueueRow }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
        {initials(row.fullName)}
      </div>
      <p className="truncate font-medium">{row.fullName}</p>
    </div>
  )
}

function tasaLabel(row: AdvisorQueueRow, measurableSinceISO: string): string {
  if (row.tasaContactoPeriodoPct == null) {
    return `Sin datos desde el ${fmtDate(measurableSinceISO)}`
  }
  return `${row.tasaContactoPeriodoPct}% (${row.contactedPeriod}/${row.totalPeriod})`
}

export function AdvisorQueueTable({
  rows,
  measurableSinceISO,
}: {
  rows: AdvisorQueueRow[]
  measurableSinceISO: string
}) {
  const columns: Column<AdvisorQueueRow>[] = [
    {
      key: 'asesor',
      header: 'Asesor',
      cell: (row) => <PersonaCell row={row} />,
    },
    {
      key: 'estado',
      header: 'Estado',
      cell: (row) => <EstadoCell row={row} />,
    },
    {
      key: 'abiertas',
      header: 'Abiertas / cupo',
      headClassName: 'text-right',
      className: 'text-right',
      cell: (row) =>
        row.hasQueueRow ? (
          <span
            className={
              (row.abiertas ?? 0) >= (row.cupo ?? 0)
                ? 'font-mono text-[13px] text-(--color-rust-ink)'
                : 'font-mono text-[13px]'
            }
          >
            {row.abiertas} / {row.cupo}
          </span>
        ) : (
          <span className="text-(--color-ink-faint)">—</span>
        ),
    },
    {
      key: 'tasa',
      header: 'Tasa de contacto',
      cell: (row) => (
        <span className="text-[13px]">
          {tasaLabel(row, measurableSinceISO)}
        </span>
      ),
    },
    {
      key: 'vencidas',
      header: 'Vencidas',
      headClassName: 'text-right',
      className: 'text-right',
      cell: (row) => (
        <span className="font-mono text-[13px]">{row.expiredPeriod}</span>
      ),
    },
    {
      key: 'ultimo-turno',
      header: 'Último turno',
      cell: (row) => (
        <span className="text-[12.5px] text-(--color-ink-soft)">
          {relativeTime(row.lastAssignedAt)}
        </span>
      ),
    },
  ]

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line)">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.advisorId}
        rowClassName={(row) => (!row.hasQueueRow ? 'opacity-80' : undefined)}
      />
    </div>
  )
}
