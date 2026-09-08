'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Clock, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { boliviaDateKey, boliviaToday } from '@/lib/dates'
import { markShipmentArrived } from '../../actions/shipments-actions'
import { dayDiff } from '../../lib/inbox-buckets'
import type { ShipmentDetail } from '../../types'

interface NextAction {
  title: string
  body: string
  /** `true` cuando el hecho ya es tarde: el acento pasa de copper a rust. */
  late: boolean
  showArrivedButton: boolean
}

/**
 * `Siguiente acción` — la tarjeta que le dice al operador qué hacer ahora con
 * este embarque.
 *
 * **El ámbar del prototipo no se copia**: el repo no tiene token ámbar y
 * `globals.css` deja escrito por qué (mide 2.31:1 sobre `--color-surface`,
 * debajo del piso de 3:1). El acento va **copper** cuando es informativo y
 * **rust** cuando el hecho ya es tarde, que es la escala que el proyecto sí
 * tiene y que además conmuta con el tema.
 */
export function NextActionCard({
  shipment,
  readyCount,
  blockedCount,
  canWrite,
}: {
  shipment: ShipmentDetail
  /** Vehículos que hoy podrían avanzar. */
  readyCount: number
  /** Vehículos que no pueden por un documento bloqueante. */
  blockedCount: number
  canWrite: boolean
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)

  const action = resolveNextAction(shipment, readyCount, blockedCount)
  const accent = action.late
    ? 'var(--color-rust-ink)'
    : 'var(--color-copper-ink)'

  async function handleMarkArrived() {
    setSaving(true)
    const res = await markShipmentArrived(shipment.id)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Arribo registrado')
    router.refresh()
  }

  return (
    <Card
      className="px-4 py-4"
      style={{
        borderColor: action.late
          ? 'color-mix(in srgb, var(--color-rust) 30%, transparent)'
          : 'color-mix(in srgb, var(--color-copper) 30%, transparent)',
      }}
    >
      <h2
        className="mb-2.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] uppercase"
        style={{ color: accent }}
      >
        <Clock size={12} /> Siguiente acción
      </h2>
      <p className="mb-1.5 text-base leading-tight font-semibold text-(--color-ink)">
        {action.title}
      </p>
      <p className="text-[12.5px] leading-relaxed text-(--color-ink-soft)">
        {action.body}
      </p>
      {canWrite && action.showArrivedButton && (
        <button
          type="button"
          onClick={handleMarkArrived}
          disabled={saving}
          className="btn btn-copper mt-3.5 w-full justify-center"
        >
          {saving && <Loader2 size={14} className="animate-spin" />} Marcar
          arribo real
        </button>
      )}
    </Card>
  )
}

/**
 * Qué decir, en orden de urgencia. Nunca afirma nada sobre vehículos que no
 * hay: un embarque vacío no «está por arribar», está sin cargar.
 */
function resolveNextAction(
  shipment: ShipmentDetail,
  readyCount: number,
  blockedCount: number,
): NextAction {
  const total = shipment.vehicles.length
  if (total === 0) {
    return {
      title: 'Sumar vehículos',
      body: 'Este embarque todavía no consolida ningún vehículo. Agregalos desde el panel de la izquierda.',
      late: false,
      showArrivedButton: false,
    }
  }

  if (shipment.arrivedAt == null) {
    const days =
      shipment.eta == null
        ? null
        : dayDiff(boliviaDateKey(shipment.eta), boliviaToday())
    const late = days != null && days > 0
    const when =
      days == null
        ? 'Todavía no tiene ETA cargada'
        : days > 0
          ? `Arribó hace ${days} d según la ETA y sigue sin confirmarse`
          : days === 0
            ? 'La ETA es hoy'
            : `La ETA es en ${-days} d`
    return {
      title: 'Confirmar el arribo',
      body: `${when} y los ${total} vehículo(s) siguen sin arribo real. Marcarlo deja registrada la fecha; avanzarlos de fase sigue siendo el lote de la izquierda, que valida los documentos de cada uno.`,
      late,
      showArrivedButton: true,
    }
  }

  if (readyCount > 0) {
    return {
      title: `Avanzar ${readyCount} de ${total}`,
      body: `${readyCount} vehículo(s) pueden pasar a su fase siguiente. Marcalos en la tabla y usá el pie de selección.${blockedCount > 0 ? ` Los otros ${blockedCount} esperan un documento.` : ''}`,
      late: false,
      showArrivedButton: false,
    }
  }

  if (blockedCount > 0) {
    return {
      title: 'Destrabar documentos',
      body: `Ningún vehículo puede avanzar: ${blockedCount} esperan un documento bloqueante. La columna «Nota» dice cuál para cada uno.`,
      late: true,
      showArrivedButton: false,
    }
  }

  return {
    title: 'Nada pendiente acá',
    body: 'El embarque ya arribó y ninguno de sus vehículos tiene una fase siguiente en la cadena.',
    late: false,
    showArrivedButton: false,
  }
}
