'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  SegmentedControl,
  type SegmentedOption,
} from '@/components/ui/segmented-control'
import {
  previewBulkCandidates,
  sendToTrash,
} from '@/features/vehiculos/actions/trash-actions'
import {
  TRASH_ORIGIN_LABEL,
  type TrashBulkCandidates,
  type TrashOrigin,
} from '@/features/vehiculos/lib/trash'

const ORIGIN_OPTIONS: SegmentedOption[] = [
  { value: 'usa', label: 'USA' },
  { value: 'china', label: 'China' },
  { value: 'oficina', label: 'Oficina' },
]

/** Nombres de columna de `margins` (docs/papelera-vehiculos.md §9) a texto. */
const MARGIN_LABEL: Record<string, string> = {
  auction_days: 'subasta terminada hace más de',
  created_days: 'cargado hace más de',
  quote_days: 'sin cotizaciones en los últimos',
  activity_days: 'sin actividad en los últimos',
  scrape_days: 'sin re-scrapear en los últimos',
  contact_days: 'sin contactos web en los últimos',
  updated_days: 'sin cambios en los últimos',
  recently_restored_days: 'excluye lo restaurado en los últimos',
}

function marginsText(margins: TrashBulkCandidates['margins']): string {
  const parts = Object.entries(margins)
    .filter(([key]) => key !== 'max_roots')
    .map(([key, days]) => `${MARGIN_LABEL[key] ?? key} ${days} días`)
  return `${parts.join(' · ')} · sin cliente, pagos, finales, repuestos en curso ni actividad logística viva (§7 excluye el resto, sin opción de forzarlo) · tope ${margins.max_roots} por lote.`
}

/**
 * Borrado por lotes (docs/papelera-vehiculos.md §9, etapa 8): un admin pide
 * candidatos por origen, ve la lista con el motivo de cada uno (y los
 * márgenes vigentes, para que "¿por qué no me propone éste?" se conteste
 * mirando), destilda lo que quiera y confirma — todo en UN solo lote
 * (`sendToTrash(roots, { kind: 'bulk' })`, la misma RPC de la etapa 5).
 *
 * `trash_bulk_candidates` ya excluyó todo lo que tiene un bloqueo o
 * advertencia de §7 (los repuestos en curso incluidos): no hay opción de
 * "forzar" nada acá, sólo destildar. Si entre que se armó la lista y se
 * confirmó un vehículo ganó repuestos en curso, `trash_vehicles` lo deja afuera
 * y lo dice en `excluded`: se muestra, no se traga.
 */
export function BulkCandidatesSection() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [origin, setOrigin] = useState<TrashOrigin>('usa')
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<TrashBulkCandidates | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [submitting, setSubmitting] = useState(false)

  function load(nextOrigin: TrashOrigin) {
    setOrigin(nextOrigin)
    setLoading(true)
    setData(null)
    setSelected(new Set())
    void previewBulkCandidates(nextOrigin).then((res) => {
      setLoading(false)
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      setData(res.data)
      setSelected(new Set(res.data.candidates.map((c) => c.id)))
    })
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleAll() {
    if (!data) {
      return
    }
    setSelected((prev) =>
      prev.size === data.candidates.length
        ? new Set()
        : new Set(data.candidates.map((c) => c.id)),
    )
  }

  async function confirm() {
    if (!data || selected.size === 0) {
      return
    }
    setSubmitting(true)
    const roots = data.candidates
      .filter((c) => selected.has(c.id))
      .map((c) => ({ origin: c.origin, id: c.id }))
    const res = await sendToTrash(roots, {
      kind: 'bulk',
      note: `Borrado por lotes — ${TRASH_ORIGIN_LABEL[origin]}`,
    })
    setSubmitting(false)
    if ('error' in res) {
      toast.error(res.error)
      return
    }
    toast.success(
      `${res.data.roots.length} vehículo(s) mandados a la papelera en un lote`,
    )
    const excluded = res.data.excluded ?? []
    if (excluded.length > 0) {
      // Quedaron afuera con repuestos en curso: no se pueden confirmar dentro de
      // un lote. Que el aviso no desaparezca solo mientras se lee la lista.
      toast.warning(
        `${excluded.length} quedaron afuera: ${excluded
          .map((e) => `${e.label ?? e.id} — ${e.message}`)
          .join(' ')}`,
        { duration: 20_000 },
      )
    }
    setOpen(false)
    setData(null)
    router.refresh()
  }

  if (!open) {
    return (
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Borrado por lotes</p>
            <p className="text-sm text-ink-soft">
              Candidatos automáticos por origen: abandono real, sin cliente ni
              plata ni actividad reciente (docs/papelera-vehiculos.md §9).
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setOpen(true)
              load(origin)
            }}
          >
            Ver candidatos
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Origen"
          size="sm"
          options={ORIGIN_OPTIONS}
          value={origin}
          onChange={(v) => load(v as TrashOrigin)}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setOpen(false)}
        >
          Cerrar
        </button>
      </div>

      {data && (
        <p className="text-xs text-ink-faint">{marginsText(data.margins)}</p>
      )}

      {loading && <p className="text-sm text-ink-soft">Buscando candidatos…</p>}

      {!loading && data && data.candidates.length === 0 && (
        <div className="rounded-md border border-dashed border-line p-6 text-center text-sm text-ink-soft">
          No hay candidatos en {TRASH_ORIGIN_LABEL[origin]} con los márgenes de
          arriba.
        </div>
      )}

      {!loading && data && data.candidates.length > 0 && (
        <>
          {data.truncated && (
            <p className="rounded-md border border-copper/30 bg-copper/5 p-2 text-sm text-(--color-copper-ink)">
              Hay {data.total_matched} candidatos; se muestran los primeros{' '}
              {data.candidates.length} (tope de {data.margins.max_roots} por
              lote).
            </p>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={
                selected.size === data.candidates.length &&
                data.candidates.length > 0
              }
              onChange={toggleAll}
            />
            {selected.size} de {data.candidates.length} seleccionados
          </label>

          <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-md border border-line">
            {data.candidates.map((c) => (
              <li key={c.id} className="flex items-start gap-3 p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(c.id)}
                  onChange={() => toggle(c.id)}
                />
                <div>
                  <p className="font-medium">
                    {c.label ?? c.id}
                    {c.identity && (
                      <span className="ml-2 text-ink-faint">
                        ({c.identity})
                      </span>
                    )}
                  </p>
                  <p className="text-ink-soft">{c.reason}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-copper btn-sm"
              disabled={selected.size === 0 || submitting}
              onClick={() => void confirm()}
            >
              {submitting
                ? 'Mandando…'
                : `Mandar ${selected.size} a la papelera`}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
