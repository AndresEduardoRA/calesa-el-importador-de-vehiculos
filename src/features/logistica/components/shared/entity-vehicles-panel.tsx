'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { searchLogisticsVehicles } from '../../queries/logistics-vehicle-search.client'
import type { VehicleSearchPage } from '@/features/vehiculos/types'
import type { ActionResult, EntityVehicleRow } from '../../types'
import type { EntitySelection } from './entity-vehicles-selection'

/** Lo que el llamante puede agregarle a una fila. Todo opcional. */
export interface EntityVehicleRowMeta {
  /** Texto de la columna «Nota» (ej. `Listo para avanzar`, `Falta el título`). */
  note?: string
  noteTone?: 'pine' | 'rust' | 'muted'
  /** Columna derecha, ya formateada (ej. `$800`). */
  trailing?: string
  /** Un dato más bajo el lote (ej. `Contenedor MSKU1234567`). */
  detail?: string
}

/**
 * Lista de vehículos consolidados en una entidad de operación masiva
 * (embarque o declaración aduanera) + asignar/quitar vía `VehicleCombobox`.
 * Mecánica idéntica en ambos casos; lo que cambia por entidad se pasa como
 * prop: el mensaje de confirmación/toast (el género y el sustantivo
 * difieren: "del embarque" vs. "de la declaración"), el fetcher de ids
 * excluidos (cada entidad tiene su propio índice único parcial de "activo a
 * la vez") y la barra de operaciones masivas (`toolbar`, contenido propio de
 * cada feature).
 *
 * **La selección múltiple es aditiva y entidad-agnóstica** (G7; la hereda G8
 * para Declaraciones). Sin `selection` el componente se comporta como antes:
 * ni columna de checkbox, ni pie. Y el panel sigue sin saber de qué entidad
 * viene — el encabezado («Los 4 vehículos del embarque») y el botón del pie
 * («Avanzar los 2 a …») los arma el llamante y llegan como nodos.
 */
export function EntityVehiclesPanel({
  vehicles,
  canWrite,
  canManageVehicles,
  onAddVehicle,
  onRemoveVehicle,
  fetchExcludedIds,
  emptyMessage,
  excludeHint,
  confirmRemoveMessage,
  addedToast,
  removedToast,
  heading,
  toolbar,
  rowMeta,
  selection,
  selectionAction,
  search = searchLogisticsVehicles,
  excludedIds,
  addPlaceholder = 'Buscar vehículo para asignar…',
  addHint,
}: {
  vehicles: EntityVehicleRow[]
  canWrite: boolean
  /** `canWrite` intersecado con la regla propia de la entidad sobre hasta
   *  qué punto de su ciclo se puede tocar la composición (ej. embarque
   *  `planned`, declaración sin `aforo_channel` asignado). Gobierna
   *  asignar/quitar, **no** avanzar de fase: son cosas distintas (§B.5). */
  canManageVehicles: boolean
  onAddVehicle: (vehicleId: string) => Promise<ActionResult>
  onRemoveVehicle: (entityVehicleId: string) => Promise<ActionResult>
  /** ⚠ Referencia estable (import de módulo, no arrow inline): va en el dep
   *  array del efecto de abajo. Ausente = no hay índice de «activo a la vez»
   *  que consultar (un embarque: pasar de uno a otro es cambiar la referencia). */
  fetchExcludedIds?: () => Promise<Set<string>>
  emptyMessage: string
  excludeHint: string
  confirmRemoveMessage: (row: EntityVehicleRow) => string
  addedToast: string
  removedToast: string
  /** Título del panel. El llamante lo arma con el sustantivo de su entidad. */
  heading?: React.ReactNode
  toolbar?: React.ReactNode
  /** Columnas extra por vehículo, indexadas por `vehicleId`. */
  rowMeta?: Map<string, EntityVehicleRowMeta>
  /** Presente = hay selección múltiple. Ausente = el panel de siempre. */
  selection?: EntitySelection
  /** El CTA del pie. Lo arma el llamante: es el único texto que depende de la
   *  entidad y de la fase destino. */
  selectionAction?: React.ReactNode
  /** El buscador del combobox. Por defecto, las fases de la cadena logística. */
  search?: (query: string, offset: number) => Promise<VehicleSearchPage>
  /** Ids que nunca se ofrecen (ej. los que ya están en la entidad), además de
   *  los de `fetchExcludedIds`. */
  excludedIds?: ReadonlySet<string>
  addPlaceholder?: string
  /** Una línea fija bajo el buscador (qué vehículos ofrece y por qué). */
  addHint?: string
}) {
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [picked, setPicked] = useState<VehiclePick>(null)
  const [adding, setAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  useEffect(() => {
    if (!canManageVehicles || !fetchExcludedIds) {
      return
    }
    fetchExcludedIds().then(setExcluded)
  }, [canManageVehicles, fetchExcludedIds, vehicles.length])

  const comboExcluded =
    excludedIds && excludedIds.size > 0
      ? new Set([...excluded, ...excludedIds])
      : excluded

  async function handleAdd(v: VehiclePick) {
    if (!v) {
      return
    }
    setAdding(true)
    const res = await onAddVehicle(v.id)
    setAdding(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setPicked(null)
    toast.success(addedToast)
  }

  async function handleRemove(row: EntityVehicleRow) {
    if (!(await confirm(confirmRemoveMessage(row)))) {
      return
    }
    setRemovingId(row.entityVehicleId)
    const res = await onRemoveVehicle(row.entityVehicleId)
    setRemovingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(removedToast)
  }

  const hasNotes =
    rowMeta != null && vehicles.some((v) => rowMeta.get(v.vehicleId)?.note)
  const hasTrailing =
    rowMeta != null && vehicles.some((v) => rowMeta.get(v.vehicleId)?.trailing)

  // Las columnas se arman según qué datos hay: sin `rowMeta` la grilla queda
  // como la lista de siempre (vehículo · fase · quitar), que es lo que sigue
  // renderizando nacionalización hasta G8.
  const columns = [
    ...(selection ? ['1.25rem'] : []),
    'minmax(0,1.3fr)',
    'minmax(0,1.1fr)',
    ...(hasNotes ? ['minmax(0,1.35fr)'] : []),
    ...(hasTrailing ? ['6rem'] : []),
    ...(canManageVehicles ? ['auto'] : []),
  ].join(' ')

  const allSelected = selection?.allSelected ?? false
  const selectedCount = selection?.selectedIds.size ?? 0

  return (
    <div className="card overflow-hidden p-0">
      {dialog}

      {(heading || (canWrite && toolbar) || selection) && (
        <div className="flex flex-wrap items-center gap-2.5 border-b border-(--color-line) px-5 py-4">
          {selection && vehicles.length > 0 && (
            <input
              type="checkbox"
              checked={allSelected}
              onChange={selection.toggleAll}
              aria-label={
                allSelected
                  ? 'Desmarcar todos los vehículos'
                  : 'Marcar todos los vehículos'
              }
              className="size-3.5 shrink-0 accent-(--color-copper)"
            />
          )}
          {heading && (
            <span className="shrink-0 text-[14.5px] font-semibold text-(--color-ink)">
              {heading}
            </span>
          )}
          <span className="min-w-1 flex-1" />
          {canWrite && toolbar}
        </div>
      )}

      {vehicles.length === 0 ? (
        <p className="px-5 py-4 text-sm text-(--color-ink-faint)">
          {emptyMessage}
        </p>
      ) : (
        <ul>
          {vehicles.map((row) => {
            const meta = rowMeta?.get(row.vehicleId)
            const checked = selection?.selectedIds.has(row.vehicleId) ?? false
            return (
              <li
                key={row.entityVehicleId}
                className="grid items-center gap-3.5 border-b border-(--color-surface-3) px-5 py-3 last:border-b-0 hover:bg-(--color-paper-soft)"
                style={{ gridTemplateColumns: columns }}
              >
                {selection && (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => selection.toggle(row.vehicleId)}
                    aria-label={`Seleccionar ${row.name} (lote ${row.lot})`}
                    className="size-3.5 accent-(--color-copper)"
                  />
                )}

                <Link
                  href={`/vehiculos/usa/${row.vehicleId}`}
                  className="min-w-0 hover:underline"
                >
                  <span className="block truncate text-[13.5px] font-semibold text-(--color-ink)">
                    {row.name}
                  </span>
                  <span className="tabular block truncate text-[11.5px] text-(--color-ink-faint)">
                    {row.lot}
                    {meta?.detail ? ` · ${meta.detail}` : ''}
                  </span>
                </Link>

                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className="size-[7px] shrink-0 rounded-full"
                    style={{
                      background:
                        row.currentStateColor ?? 'var(--color-ink-faint)',
                    }}
                  />
                  <span className="min-w-0 truncate text-[12.5px] text-(--color-ink-soft)">
                    {row.currentStateName ?? 'Sin fase'}
                  </span>
                </div>

                {hasNotes && (
                  <span
                    className={`min-w-0 truncate text-[12.5px] ${noteClass(meta?.noteTone)}`}
                  >
                    {meta?.note ?? '—'}
                  </span>
                )}

                {hasTrailing && (
                  <span className="tabular truncate text-right text-[12.5px] text-(--color-ink-soft)">
                    {meta?.trailing ?? '—'}
                  </span>
                )}

                {canManageVehicles && (
                  <button
                    type="button"
                    onClick={() => handleRemove(row)}
                    disabled={removingId === row.entityVehicleId}
                    className="btn btn-icon btn-icon-danger"
                    title="Quitar"
                  >
                    {removingId === row.entityVehicleId ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {/* El pie no existe con selección vacía: un «0 seleccionados» con un
          botón que no puede hacer nada es exactamente el pie fantasma. */}
      {selection && selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
          <span className="text-[12.5px] text-(--color-ink-faint)">
            {selectedCount} seleccionado{selectedCount === 1 ? '' : 's'}
          </span>
          <span className="min-w-1 flex-1" />
          {selectionAction}
        </div>
      )}

      {canManageVehicles && (
        <div className="border-t border-(--color-line) px-5 py-3.5">
          <p className="label mb-2">Agregar vehículo</p>
          <div className="flex items-center gap-2">
            <VehicleCombobox
              value={picked}
              onChange={handleAdd}
              placeholder={addPlaceholder}
              excludeIds={comboExcluded}
              search={search}
            />
            {adding && (
              <Loader2
                size={14}
                className="animate-spin text-(--color-ink-faint)"
              />
            )}
          </div>
          {addHint && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">{addHint}</p>
          )}
          {excluded.size > 0 && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              {excludeHint}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** El hue como color de TEXTO va con su token `-ink`, no con el hue base. */
function noteClass(tone: EntityVehicleRowMeta['noteTone']): string {
  if (tone === 'pine') {
    return 'font-medium text-(--color-pine-ink)'
  }
  if (tone === 'rust') {
    return 'font-semibold text-(--color-rust-ink)'
  }
  return 'text-(--color-ink-faint)'
}
