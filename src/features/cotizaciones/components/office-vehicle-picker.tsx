'use client'

import { useEffect, useState } from 'react'
import { Building2, Loader2, Search, X } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import {
  fetchOfficeVehicleById,
  fetchOfficeVehicleOptions,
  type OfficeVehicleOption,
} from '@/features/catalogo/queries/office-vehicles.client'

const STATUS_LABEL: Record<string, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
  withdrawn: 'Retirado',
}

/**
 * Selector de un vehículo del catálogo Oficina para vincular a la cotización.
 *
 * Es lo que habilita marcar una cotización como **final** cuando lo que se
 * vende ya está en la oficina: el CHECK `quotes_final_requires_vehicle` exige
 * un vínculo, y hasta ahora `office_vehicles` no tenía forma de llegar al
 * cotizador.
 *
 * No filtra por estado a propósito — se puede cotizar algo reservado, y ver el
 * estado en la lista es parte de la información que el asesor necesita.
 */
export function OfficeVehiclePicker({
  selectedId,
  onSelect,
  live,
}: {
  selectedId: string | null
  onSelect: (v: OfficeVehicleOption | null) => void
  live: boolean
}) {
  const [term, setTerm] = useState('')
  const [rows, setRows] = useState<OfficeVehicleOption[] | null>(null)
  /** El que el usuario acaba de tocar en esta sesión del selector. */
  const [picked, setPicked] = useState<OfficeVehicleOption | null>(null)
  /** El que se trajo por id al abrir el editor de una cotización vinculada. */
  const [fetched, setFetched] = useState<OfficeVehicleOption | null>(null)

  // `selected` se DERIVA de `selectedId`, no se sincroniza con un efecto: la
  // fuente de verdad es el estado del wizard, y mantener una copia obligaba a
  // un `setState` síncrono dentro del efecto para limpiarla al desvincular.
  const selected =
    selectedId == null
      ? null
      : picked?.id === selectedId
        ? picked
        : fetched?.id === selectedId
          ? fetched
          : null

  // Sólo pide por id lo que todavía no tiene; el `setState` vive en el callback
  // asíncrono, no en el cuerpo del efecto.
  useEffect(() => {
    if (!selectedId || selected) {
      return
    }
    let alive = true
    fetchOfficeVehicleById(selectedId)
      .then((v) => {
        if (alive) {
          setFetched(v)
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [selectedId, selected])

  // Búsqueda con rebote: el input es libre y cada tecla dispararía una query.
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      fetchOfficeVehicleOptions(term)
        .then((r) => {
          if (alive) {
            setRows(r)
          }
        })
        .catch(() => {
          if (alive) {
            setRows([])
          }
        })
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term])

  return (
    <div className="space-y-3">
      {selected && (
        <div className="flex items-center gap-3 rounded-lg border border-(--color-copper) bg-(--color-surface-2) p-3">
          {selected.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={selected.imageUrl}
              alt=""
              className="h-12 w-16 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded bg-(--color-surface-3)">
              <Building2 size={16} className="text-(--color-ink-faint)" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{selected.title}</p>
            <p className="text-xs text-(--color-ink-faint)">
              {STATUS_LABEL[selected.status] ?? selected.status}
              {selected.price_usd != null &&
                ` · ${fmtUsd(selected.price_usd, live)}`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-icon"
            title="Desvincular"
            onClick={() => {
              setPicked(null)
              onSelect(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="relative">
        <Search
          size={14}
          className="absolute top-1/2 left-3 -translate-y-1/2 text-(--color-ink-faint)"
        />
        <input
          className="input pl-8"
          placeholder="Buscar por marca, modelo o título…"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </div>

      {rows === null ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-(--color-ink-soft)">
          <Loader2 size={14} className="animate-spin" /> Buscando…
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-8 text-center text-sm text-(--color-ink-soft)">
          {term
            ? 'Ningún vehículo de oficina coincide con la búsqueda.'
            : 'El catálogo Oficina está vacío.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => {
                  setPicked(v)
                  onSelect(v)
                }}
                className={`flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors hover:border-(--color-copper) ${
                  v.id === selected?.id
                    ? 'border-(--color-copper) bg-(--color-surface-2)'
                    : 'border-(--color-line)'
                }`}
              >
                {v.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={v.imageUrl}
                    alt=""
                    className="h-10 w-14 shrink-0 rounded object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3)">
                    <Building2 size={14} className="text-(--color-ink-faint)" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{v.title}</p>
                  <p className="text-xs text-(--color-ink-faint)">
                    {[v.brand, v.model, v.year].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="badge shrink-0 text-[11px]">
                  {STATUS_LABEL[v.status] ?? v.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
