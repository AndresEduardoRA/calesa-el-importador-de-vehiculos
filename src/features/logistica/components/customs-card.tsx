import { AlertTriangle, FileStack, UserRound } from 'lucide-react'
import { boliviaToday, fmtDate } from '@/lib/dates'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import type { CustomsDeclarationListItem } from '../types'

const AFORO_LABEL: Record<string, string> = {
  green: 'Verde',
  yellow: 'Amarillo',
  red: 'Rojo',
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

/** Días hasta `dueDate` (negativo si ya venció). */
function daysUntil(dueDate: string): number {
  const today = new Date(`${boliviaToday()}T00:00:00`)
  const due = new Date(`${dueDate}T00:00:00`)
  return Math.round((due.getTime() - today.getTime()) / 86_400_000)
}

/**
 * Urgencia del plazo de pago de tributos: es la alerta de mayor valor del
 * módulo (3 días hábiles desde la aceptación; vencerla cuesta multas y
 * almacenaje — ver README), así que se muestra siempre que hay
 * `tax_due_date`, no solo cuando ya está vencido. No hay columna de "pagado"
 * en `customs_declarations` (el pago en sí es un `vehicle_expense`, fuera de
 * esta tabla): la urgencia se calcula sobre la fecha nomás.
 */
/** ⚠ **Sin consumidores desde G11, y el archivo entero con él.** `CustomsCard`
 *  ya estaba muerto antes (`CustomsTable` lo reemplazó en G8) y el único uso
 *  vivo de `TaxDueBadge` era `vehicle-drawer/resumen-tab.tsx`, que se retiró
 *  con el drawer operativo. Se conserva por pedido explícito, no por uso.
 *
 *  Si vuelve a hacer falta un plazo de tributos en pantalla, **no es esto**:
 *  `taxDueLabel()` de `lib/tax-payment.ts` es el reemplazo, y la diferencia
 *  importa —este badge decide la urgencia **solo por fecha**, así que pinta
 *  «Vencido hace 12 d» sobre una DUI ya pagada; `taxDueLabel()` mira el pago,
 *  vía `logistics_customs_tax_status()`—. Es el mismo bug que G11 cerró en
 *  `logistics_inbox_facts`. La ficha del vehículo ya usa el reemplazo
 *  (`vehicle-page/belongs-to-card.tsx`). */
export function TaxDueBadge({ taxDueDate }: { taxDueDate: string }) {
  const days = daysUntil(taxDueDate)
  const style: React.CSSProperties =
    days < 0 || days <= 1
      ? {
          color: 'var(--color-rust)',
          background: 'var(--color-rust-soft)',
          borderColor: 'transparent',
        }
      : days <= 3
        ? {
            color: 'var(--color-copper-dark)',
            background: 'var(--color-copper-soft)',
            borderColor: 'transparent',
          }
        : {
            color: 'var(--color-ink-soft)',
            background: 'var(--color-surface-2)',
            borderColor: 'transparent',
          }
  const label =
    days < 0
      ? `Vencido hace ${Math.abs(days)}d`
      : days === 0
        ? 'Vence hoy'
        : `Vence en ${days}d`
  return (
    <span
      className="badge flex items-center gap-1 shrink-0"
      style={style}
      title={`Plazo de pago de tributos: ${fmtDate(taxDueDate)}`}
    >
      {(days < 0 || days <= 3) && <AlertTriangle size={11} />}
      {label}
    </span>
  )
}

/** Card mínima de una declaración: DUI, canal de aforo, vehículos, despachante, plazo de pago. */
export function CustomsCard({
  declaration,
  visitedAt,
  isLastVisited,
  onOpen,
}: {
  declaration: CustomsDeclarationListItem
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `customs`. Lo baja el listado. */
  isLastVisited?: boolean
  onOpen: () => void
}) {
  const visited = visitedAt != null

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`card flex flex-col gap-2 p-4 text-left transition-colors hover:border-(--color-copper) ${visitedCardClass(visited)}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <FileStack size={15} className="shrink-0 text-(--color-copper)" />
          {visited && <VisitedDot />}
          <span className={`truncate ${visitedTitleClass(visited)}`}>
            {declaration.duiNumber ?? 'Sin número de DUI'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <VisitedBadgeSlot at={visitedAt} last={isLastVisited} />
          {declaration.aforoChannel && (
            <span
              className="badge"
              style={AFORO_STYLE[declaration.aforoChannel]}
            >
              {AFORO_LABEL[declaration.aforoChannel] ??
                declaration.aforoChannel}
            </span>
          )}
        </div>
      </div>

      {declaration.brokerName && (
        <p className="flex items-center gap-1.5 truncate text-sm text-(--color-ink-soft)">
          <UserRound size={12} className="shrink-0 text-(--color-ink-faint)" />
          {declaration.brokerName}
        </p>
      )}

      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-(--color-ink-faint)">
        <span>
          {declaration.vehicleCount}{' '}
          {declaration.vehicleCount === 1 ? 'vehículo' : 'vehículos'}
        </span>
        {declaration.taxDueDate && (
          <TaxDueBadge taxDueDate={declaration.taxDueDate} />
        )}
      </div>
    </button>
  )
}
