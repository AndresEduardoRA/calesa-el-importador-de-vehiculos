'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDate } from '@/lib/utils'
import { aforoBadgeClass, aforoDotVar, aforoLabel } from '../../lib/aforo'
import type { CustomsDeclarationDetail } from '../../types'

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-(--color-surface-3) py-2.5 last:border-b-0">
      <span className="shrink-0 text-[12.5px] text-(--color-ink-faint)">
        {label}
      </span>
      <span className="min-w-0 truncate text-right text-[12.5px] font-medium text-(--color-ink)">
        {value ?? '—'}
      </span>
    </div>
  )
}

/**
 * `Datos de la declaración` — la tarjeta derecha. Absorbe el `ResumenTab` del
 * drawer: mismos campos, ahora en una tarjeta de página en vez de una pestaña,
 * igual que `ShipmentDataCard` absorbió el suyo en G7.
 *
 * El aforo sale de `lib/aforo.ts` y no del `AFORO_STYLE` que el drawer tenía
 * copiado: esa copia pintaba el texto con el hue base del tema y se caía por
 * debajo de 4.5:1 en oscuro (§B.6).
 */
export function CustomsDataCard({
  declaration,
  canWrite,
  onEdit,
  onDelete,
  deleting,
}: {
  declaration: CustomsDeclarationDetail
  canWrite: boolean
  onEdit: () => void
  onDelete: () => void
  deleting: boolean
}) {
  return (
    <Card className="px-4 py-4">
      <div className="mb-3 flex items-center gap-2.5">
        <h2 className="text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Datos de la declaración
        </h2>
        <span className="flex-1" />
        {canWrite && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onEdit}
              disabled={deleting}
              className="flex items-center gap-1 text-[11.5px] font-medium text-(--color-copper-ink) hover:underline disabled:opacity-50"
            >
              <Pencil size={11} /> Editar
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="flex items-center gap-1 text-[11.5px] font-medium text-(--color-rust-ink) hover:underline disabled:opacity-50"
            >
              <Trash2 size={11} />
              {deleting ? 'Eliminando…' : 'Eliminar'}
            </button>
          </div>
        )}
      </div>

      <div className="mb-3 flex items-center gap-2">
        <span className={aforoBadgeClass(declaration.aforoChannel)}>
          <span
            aria-hidden
            className="size-[6px] shrink-0 rounded-full"
            style={{ background: aforoDotVar(declaration.aforoChannel) }}
          />
          {aforoLabel(declaration.aforoChannel)}
        </span>
        <span className="text-[11.5px] text-(--color-ink-faint)">
          {declaration.aforoChannel == null
            ? 'La aduana todavía no asignó canal'
            : declaration.aforoChannel === 'red'
              ? 'Reconocimiento físico'
              : declaration.aforoChannel === 'yellow'
                ? 'Revisión documental'
                : 'Levante directo'}
        </span>
      </div>

      <div>
        <Row label="Número de DUI" value={declaration.duiNumber} />
        <Row label="Despachante" value={declaration.brokerName} />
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
        <p className="mt-3 rounded-lg bg-(--color-surface-3) p-2.5 text-[12.5px] text-(--color-ink-soft)">
          {declaration.notes}
        </p>
      )}
    </Card>
  )
}
