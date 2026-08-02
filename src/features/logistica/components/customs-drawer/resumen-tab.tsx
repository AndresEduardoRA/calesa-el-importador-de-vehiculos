import { Pencil } from 'lucide-react'
import { fmtDate } from '@/lib/utils'
import type { CustomsDeclarationDetail } from '../../types'

const AFORO_LABEL: Record<string, string> = {
  green: 'Verde — levante directo',
  yellow: 'Amarillo — revisión documental',
  red: 'Rojo — reconocimiento físico',
}

const AFORO_STYLE: Record<string, React.CSSProperties> = {
  green: {
    color: 'var(--color-pine)',
    background: 'var(--color-pine-soft)',
    borderColor: 'transparent',
  },
  yellow: {
    color: 'var(--color-copper-dark)',
    background: 'var(--color-copper-soft)',
    borderColor: 'transparent',
  },
  red: {
    color: 'var(--color-rust)',
    background: 'var(--color-rust-soft)',
    borderColor: 'transparent',
  },
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  )
}

export function ResumenTab({
  declaration,
  brokerName,
  canWrite,
  onEdit,
}: {
  declaration: CustomsDeclarationDetail
  brokerName: string | null
  canWrite: boolean
  onEdit: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        {declaration.aforoChannel ? (
          <span className="badge" style={AFORO_STYLE[declaration.aforoChannel]}>
            {AFORO_LABEL[declaration.aforoChannel] ?? declaration.aforoChannel}
          </span>
        ) : (
          <span className="badge">Sin canal de aforo</span>
        )}
        {canWrite && (
          <button onClick={onEdit} className="btn btn-ghost btn-sm">
            <Pencil size={13} /> Editar
          </button>
        )}
      </div>
      <div className="divide-y divide-(--color-line)">
        <Row label="Número de DUI" value={declaration.duiNumber} />
        <Row label="Despachante" value={brokerName} />
        <Row label="Recinto aduanero" value={declaration.customsWarehouse} />
        <Row
          label="Fecha de aceptación"
          value={fmtDate(declaration.acceptedAt)}
        />
        <Row
          label="Plazo de pago de tributos"
          value={fmtDate(declaration.taxDueDate)}
        />
      </div>
      {declaration.notes && (
        <p className="rounded bg-(--color-surface-2) p-2.5 text-sm text-(--color-ink-soft)">
          {declaration.notes}
        </p>
      )}
    </div>
  )
}
