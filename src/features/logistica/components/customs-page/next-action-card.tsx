'use client'

import { Clock } from 'lucide-react'
import { fmtDayMonth } from '@/lib/dates'
import { taxDueLabel, type DeclarationTaxStatus } from '../../lib/tax-payment'
import type { CustomsDeclarationDetail } from '../../types'

interface NextAction {
  title: string
  body: string
  /** `true` cuando el hecho ya es tarde: el acento pasa de copper a rust. */
  late: boolean
  cta: 'registrar-pago' | 'cerrar-dui' | 'editar' | null
  ctaLabel: string
}

/**
 * Banner de ancho completo de `/logistica/declaraciones/[id]` — le dice al
 * operador qué hacer ahora con esta DUI, y **cumple el verbo** que la fila de
 * la tabla anuncia. La tabla es la promesa; esto es el botón.
 *
 * Mismo restyle que tenía la tarjeta del embarque (antes del paso de Embarques): pasó de tarjeta
 * angosta en la columna derecha a banner arriba de la grilla, calcando el
 * peso visual que le da el prototipo a "Cerrar la declaración". La lógica de
 * `resolveNextAction` no se tocó, solo el layout.
 *
 * **El ámbar del prototipo no se copia**, mismo criterio que fijó G7 en la
 * tarjeta de embarques: el repo no tiene token ámbar y `globals.css` deja
 * escrito por qué. El acento va copper cuando es informativo y rust cuando el
 * hecho ya es tarde.
 */
export function CustomsNextActionCard({
  declaration,
  tax,
  today,
  canWriteCustoms,
  canWriteExpenses,
  readyCount,
  blockedCount,
  onRegisterPayment,
  onCloseDeclaration,
  onEdit,
}: {
  declaration: CustomsDeclarationDetail
  tax: DeclarationTaxStatus
  today: string
  canWriteCustoms: boolean
  canWriteExpenses: boolean
  readyCount: number
  blockedCount: number
  onRegisterPayment: () => void
  onCloseDeclaration: () => void
  onEdit: () => void
}) {
  const action = resolveNextAction(
    declaration,
    tax,
    today,
    readyCount,
    blockedCount,
  )
  const accent = action.late
    ? 'var(--color-rust-ink)'
    : 'var(--color-copper-ink)'

  const allowed =
    action.cta === 'registrar-pago' ? canWriteExpenses : canWriteCustoms
  const onClick =
    action.cta === 'registrar-pago'
      ? onRegisterPayment
      : action.cta === 'cerrar-dui'
        ? onCloseDeclaration
        : onEdit

  return (
    <div
      className="card flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5"
      style={{
        borderColor: action.late
          ? 'color-mix(in srgb, var(--color-rust) 30%, transparent)'
          : 'color-mix(in srgb, var(--color-copper) 30%, transparent)',
      }}
    >
      <div className="min-w-0">
        <h2 className="mb-1.5 flex items-center gap-1.5 text-[14.5px] font-semibold text-(--color-ink)">
          <Clock size={15} style={{ color: accent }} className="shrink-0" />
          {action.title}
        </h2>
        <p className="text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          {action.body}
        </p>
      </div>
      {action.cta != null && allowed && (
        <button
          type="button"
          onClick={onClick}
          className="btn btn-copper shrink-0"
        >
          {action.ctaLabel}
        </button>
      )}
    </div>
  )
}

/**
 * Qué decir, en orden de urgencia. Es la misma precedencia que
 * `customsRowAction()` usa para la tabla —falta el número → pagada → vencida →
 * el resto—, para que la fila y la página no prometan cosas distintas; lo que
 * agrega acá es el estado de los vehículos, que la tabla no muestra.
 *
 * Nunca afirma nada sobre vehículos que no hay: una DUI sin vehículos no está
 * «por pagarse», está sin armar.
 */
function resolveNextAction(
  declaration: CustomsDeclarationDetail,
  tax: DeclarationTaxStatus,
  today: string,
  readyCount: number,
  blockedCount: number,
): NextAction {
  const total = declaration.vehicles.length
  if (total === 0) {
    return {
      title: 'Sumar vehículos',
      body: 'Esta declaración todavía no ampara ningún vehículo. Agregalos desde el panel de la izquierda; después de que la aduana asigne el canal de aforo ya no se puede cambiar la composición.',
      late: false,
      cta: null,
      ctaLabel: '',
    }
  }

  if (declaration.duiNumber == null) {
    return {
      title: 'Cargar el número de DUI',
      body: 'Sin el número no hay plazo de tributos que correr, y el trámite no se puede seguir desde acá. Cargalo en «Datos de la declaración».',
      late: false,
      cta: 'editar',
      ctaLabel: 'Cargar número',
    }
  }

  if (tax.status === 'pagado') {
    const missing = tax.paidVehicles - tax.vehiclesWithReceipt
    const receipt =
      missing > 0
        ? ` Falta el comprobante en ${missing} de ${tax.paidVehicles}: cargalo desde la ficha del vehículo.`
        : ''
    return {
      title: 'Cerrar la declaración',
      body: `Los tributos quedaron pagados${tax.lastPaymentDate ? ` el ${fmtDayMonth(tax.lastPaymentDate)}` : ''}.${receipt} ${
        readyCount > 0
          ? `${readyCount} de ${total} vehículo(s) pueden salir de nacionalización.`
          : blockedCount > 0
            ? `Ninguno puede salir todavía: ${blockedCount} esperan un documento bloqueante.`
            : 'Ninguno tiene una fase siguiente en la cadena.'
      }`,
      late: false,
      cta: 'cerrar-dui',
      ctaLabel: 'Cerrar DUI',
    }
  }

  const plazo = taxDueLabel({ duiNumber: declaration.duiNumber, tax }, today)
  const partial =
    tax.status === 'parcial'
      ? ` Ya hay tributos cargados en ${tax.paidVehicles} de ${tax.activeVehicles}: falta${tax.activeVehicles - tax.paidVehicles === 1 ? '' : 'n'} ${tax.activeVehicles - tax.paidVehicles}.`
      : ''
  return {
    title: 'Registrar el pago de tributos',
    body: `${plazo.text}.${partial} Cada día de mora suma almacenaje y multa en el recinto.`,
    late: plazo.tone === 'critico',
    cta: 'registrar-pago',
    ctaLabel: 'Registrar pago',
  }
}
