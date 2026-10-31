'use client'

import { useState } from 'react'
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import {
  createTransportRoute,
  updateTransportRoute,
} from '@/features/configuracion/actions/transport-actions'
import type {
  RouteWithRates,
  TransportRouteKey,
} from '@/features/cotizaciones/queries/transport-routes.client'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

/**
 * Cabecera de una ruta de transporte dentro del modal de ayuda: los orígenes a
 * los que aplica y la nota al pie. Admin/owner los editan aquí mismo, y también
 * crean la ruta si todavía no existe en `transport_routes` (sin esto no hay
 * `route.id` al que colgar tarifas, así que no se puede empezar el CRUD).
 */
export function TransportRouteMeta({
  route,
  routeKey,
  defaultName,
  originsLabel,
  onChanged,
}: {
  route: RouteWithRates | null
  /** Clave fija de la ruta (`usa_chile` / `usa_bolivia` / `china` / `dealer`). */
  routeKey: TransportRouteKey
  /** Nombre con el que se crea la ruta si aún no existe. */
  defaultName: string
  /** «Aplica desde:» en USA, «Origen:» en China. */
  originsLabel: string
  onChanged: () => void | Promise<void>
}) {
  const { canEdit } = useQuoteDefaults()
  const [editing, setEditing] = useState(false)
  const [origins, setOrigins] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!route) {
      return
    }
    setBusy(true)
    const res = await updateTransportRoute(route.id, {
      name: route.name,
      origins: origins
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      note: note.trim() || null,
    })
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    await onChanged()
    setEditing(false)
  }

  async function createRoute() {
    setBusy(true)
    const res = await createTransportRoute({
      key: routeKey,
      name: defaultName,
    })
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    await onChanged()
  }

  if (!route && canEdit) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-(--color-line) bg-(--color-surface-2)/40 p-2.5 text-xs">
        <span className="text-(--color-ink-soft)">
          Esta ruta todavía no existe en la base de datos.
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={createRoute}
          className="btn btn-copper btn-sm shrink-0 gap-1"
        >
          {busy ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Plus size={13} />
          )}
          Crear ruta
        </button>
      </div>
    )
  }

  if (editing) {
    return (
      <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2)/40 p-2.5">
        <label className="block text-xs text-(--color-ink-soft)">
          {originsLabel}
          <input
            autoFocus
            className="input mt-1 text-xs"
            placeholder="Separados por coma"
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
          />
        </label>
        <label className="block text-xs text-(--color-ink-soft)">
          Nota
          <input
            className="input mt-1 text-xs"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="flex justify-end gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={save}
            title="Guardar"
            className={iconBtn}
          >
            {busy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Check size={13} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            title="Cancelar"
            className={iconBtn}
          >
            <X size={13} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1">
        <p className="text-xs text-(--color-ink-soft)">{originsLabel}</p>
        {canEdit && route && (
          <button
            type="button"
            title="Editar orígenes y nota"
            className={iconBtn}
            onClick={() => {
              setOrigins((route.origins ?? []).join(', '))
              setNote(route.note ?? '')
              setEditing(true)
            }}
          >
            <Pencil size={12} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(route?.origins ?? []).map((loc, i) => (
          <span
            key={i}
            className="rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-0.5 text-xs text-(--color-ink-soft)"
          >
            {loc}
          </span>
        ))}
      </div>
    </div>
  )
}
