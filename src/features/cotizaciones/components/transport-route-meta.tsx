'use client'

import { useState } from 'react'
import { Check, Loader2, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { updateTransportRoute } from '@/features/configuracion/actions/transport-actions'
import type { RouteWithRates } from '@/features/cotizaciones/queries/transport-routes.client'

const iconBtn =
  'rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

/**
 * Cabecera de una ruta de transporte dentro del modal de ayuda: los orígenes a
 * los que aplica y la nota al pie. Admin/owner los editan aquí mismo.
 */
export function TransportRouteMeta({
  route,
  originsLabel,
  onChanged,
}: {
  route: RouteWithRates | null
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
        {(route?.origins ?? []).map((loc) => (
          <span
            key={loc}
            className="rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-0.5 text-xs text-(--color-ink-soft)"
          >
            {loc}
          </span>
        ))}
      </div>
    </div>
  )
}
