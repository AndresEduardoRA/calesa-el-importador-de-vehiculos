'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Clock, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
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
  /** `true` cuando hay algo para avanzar en lote ya mismo. */
  showBulkButton: boolean
}

/**
 * `Avanzar los que ya pueden` — el banner de ancho completo de
 * `docs/rediseno/logistica.dc.html` ("Embarque · detalle"), arriba de la
 * grilla de dos columnas. Hasta este rediseño era una tarjeta angosta en la
 * columna derecha (`Siguiente acción`); el prototipo la sube de peso visual
 * porque es la única acción que la pantalla empuja de entrada — se restyleó
 * el layout, no la lógica: `resolveNextAction` sigue siendo la misma fuente
 * de verdad de qué decir, en el mismo orden de urgencia.
 *
 * **El ámbar del prototipo no se copia**: el repo no tiene token ámbar para
 * este acento y `globals.css` deja escrito por qué (mide 2.31:1 sobre
 * `--color-surface`, debajo del piso de 3:1). El acento va **copper** cuando
 * es informativo y **rust** cuando el hecho ya es tarde, que es la escala que
 * el proyecto sí tiene y que además conmuta con el tema.
 */
export function NextActionCard({
  shipment,
  readyCount,
  blockedCount,
  canWrite,
  onOpenBulk,
}: {
  shipment: ShipmentDetail
  /** Vehículos que hoy podrían avanzar. */
  readyCount: number
  /** Vehículos que no pueden por un documento bloqueante. */
  blockedCount: number
  canWrite: boolean
  /** Abre el modal de cambio de fase en lote — mismo modal que "Avanzar en
   *  lote" de la barra de la tabla. */
  onOpenBulk: () => void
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
      {canWrite && action.showArrivedButton && (
        <button
          type="button"
          onClick={handleMarkArrived}
          disabled={saving}
          className="btn btn-copper shrink-0"
        >
          {saving && <Loader2 size={14} className="animate-spin" />} Marcar
          arribo real
        </button>
      )}
      {canWrite && action.showBulkButton && (
        <button
          type="button"
          onClick={onOpenBulk}
          className="btn btn-copper shrink-0"
        >
          Marcar los {readyCount} listos
          <ArrowRight size={15} />
        </button>
      )}
    </div>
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
      showBulkButton: false,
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
      showBulkButton: false,
    }
  }

  if (readyCount > 0) {
    return {
      title: `Avanzar los que ya pueden`,
      body: `${readyCount} de ${total} pueden pasar de fase hoy.${blockedCount > 0 ? ` ${blockedCount} esperan un documento.` : ''}`,
      late: false,
      showArrivedButton: false,
      showBulkButton: true,
    }
  }

  if (blockedCount > 0) {
    return {
      title: 'Destrabar documentos',
      body: `Ningún vehículo puede avanzar: ${blockedCount} esperan un documento bloqueante. La columna «Nota» dice cuál para cada uno.`,
      late: true,
      showArrivedButton: false,
      showBulkButton: false,
    }
  }

  return {
    title: 'Nada pendiente acá',
    body: 'El embarque ya arribó y ninguno de sus vehículos tiene una fase siguiente en la cadena.',
    late: false,
    showArrivedButton: false,
    showBulkButton: false,
  }
}
