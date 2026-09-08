import { Pencil } from 'lucide-react'
import { fmtDate } from '@/lib/utils'
import { aforoBadgeClass, aforoDotVar, aforoLabel } from '../../lib/aforo'
import type { CustomsDeclarationDetail } from '../../types'

/** La glosa larga del canal. La etiqueta corta y los colores vienen de
 *  `lib/aforo.ts`: la copia que este archivo tenía pintaba el texto con el hue
 *  base del tema y se caía por debajo de 4.5:1 en oscuro (§B.6). */
const AFORO_GLOSS: Record<string, string> = {
  green: 'levante directo',
  yellow: 'revisión documental',
  red: 'reconocimiento físico',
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
          <span className={aforoBadgeClass(declaration.aforoChannel)}>
            <span
              aria-hidden
              className="size-[6px] shrink-0 rounded-full"
              style={{ background: aforoDotVar(declaration.aforoChannel) }}
            />
            {aforoLabel(declaration.aforoChannel)} —{' '}
            {AFORO_GLOSS[declaration.aforoChannel]}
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
