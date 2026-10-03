'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { Package, Phone, Truck, User } from 'lucide-react'
import { describeArrival } from '../../lib/vehicle-arrival'
import type { PedidoGroup } from '../../types'

/**
 * La fila separadora de un vehículo, como en el Excel: el vehículo (con su lote y
 * su VIN), el cliente y cuántos repuestos trae. Es lo único que muestra el
 * vehículo: el proyecto no repite esos datos en cada fila.
 *
 * **La llegada del vehículo** (B5, §8) también va acá: «Llegó 12/09/2026», «Pasó,
 * sin fecha registrada» o «Aún no llegó» con la estimada. La regla es de la base
 * (`part_projects_vehicle_status`); esto sólo la dice.
 *
 * El nombre del vehículo abre el detalle del proyecto. El contenido va en un bloque `sticky left-0`: al desplazar la hoja de lado, el
 * encabezado del vehículo se queda a la vista en vez de irse con las columnas.
 *
 * Un vehículo vinculado que ya no se puede leer (papelera, o sin acceso) se
 * marca «Vehículo no disponible» y se muestra con su foto: el proyecto no se
 * esconde, tiene plata pagada y piezas en tránsito.
 */
export function PedidoGroupHeader({
  group,
  columnCount,
  selectable,
  selectedCount,
  projectHref,
  onToggle,
}: {
  group: PedidoGroup
  /** El detalle del proyecto, con el `returnTo` de esta pantalla. */
  projectHref: string
  /** Cantidad de columnas de la hoja (para el `colSpan`). */
  columnCount: number
  selectable: boolean
  selectedCount: number
  onToggle: (checked: boolean) => void
}) {
  const { vehicle } = group
  const isLooseSale = group.kind === 'loose_sale'
  // Una venta suelta no tiene vehículo (B8): no hay llegada que decir.
  const arrival =
    group.arrival && !isLooseSale ? describeArrival(group.arrival) : null
  const total = group.items.length
  const all = total > 0 && selectedCount === total
  const some = selectedCount > 0 && !all

  const checkboxRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = some
    }
  }, [some])

  return (
    <tr className="border-b border-(--color-line) bg-(--color-paper-soft)">
      <th
        colSpan={columnCount}
        scope="colgroup"
        className="px-2.5 py-2 text-left font-normal"
      >
        <div className="sticky left-0 flex w-[min(calc(100vw-4rem),64rem)] flex-wrap items-center gap-x-4 gap-y-1">
          {selectable && total > 0 && (
            <input
              ref={checkboxRef}
              type="checkbox"
              checked={all}
              onChange={(e) => onToggle(e.target.checked)}
              aria-label={`Seleccionar los ${total} repuestos de ${vehicle.label}`}
              className="h-3.5 w-3.5 shrink-0 accent-(--color-copper)"
            />
          )}

          <Link
            href={projectHref}
            className="text-[13px] font-semibold text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
          >
            {vehicle.label}
          </Link>
          {vehicle.lot && (
            <span className="tabular text-[11.5px] text-(--color-ink-faint)">
              Lote {vehicle.lot}
            </span>
          )}
          {vehicle.vin && (
            <span className="font-mono text-[11.5px] text-(--color-ink-soft)">
              {vehicle.vin}
            </span>
          )}
          {isLooseSale && (
            <span
              className="badge"
              title="Un repuesto que salió del stock y se vendió a otra persona: no tiene vehículo"
            >
              Sin vehículo
            </span>
          )}
          {group.closed && (
            <span
              className="badge"
              title="El proyecto está archivado: se ve porque pediste incluir cerrados"
            >
              Cerrado
            </span>
          )}
          {vehicle.mode === 'unavailable' && (
            <span
              className="badge"
              title="Los datos son los que se copiaron al crear el proyecto"
            >
              Vehículo no disponible
            </span>
          )}

          <span className="flex items-center gap-1 text-[12px] text-(--color-ink-soft)">
            <User size={12} aria-hidden className="shrink-0" />
            {group.clientName}
          </span>
          {group.clientPhone && (
            <span className="tabular flex items-center gap-1 text-[12px] text-(--color-ink-faint)">
              <Phone size={12} aria-hidden className="shrink-0" />
              {group.clientPhone}
            </span>
          )}

          {arrival && (
            <span
              data-arrival={group.arrival?.status}
              className="tabular flex items-center gap-1 text-[12px] text-(--color-ink-soft)"
              title="Llegada del vehículo"
            >
              <Truck size={12} aria-hidden className="shrink-0" />
              <span
                className={
                  arrival.tone === 'done'
                    ? 'font-medium text-(--color-pine-ink)'
                    : arrival.tone === 'ended'
                      ? 'font-medium text-(--color-rust-ink)'
                      : undefined
                }
              >
                {arrival.label}
              </span>
              {arrival.etaLabel && (
                <span className="text-(--color-ink-faint)">
                  · {arrival.etaLabel}
                </span>
              )}
            </span>
          )}

          <span className="tabular ml-auto flex items-center gap-2 text-[11.5px] text-(--color-ink-faint)">
            {group.stockCount > 0 && (
              <span
                data-stock-count={group.stockCount}
                className="flex items-center gap-1"
                title="Repuestos de este proyecto que están en stock: la hoja los esconde (filtro «Incluir stock»)"
              >
                <Package size={12} aria-hidden />
                {group.stockCount} en stock
              </span>
            )}
            {total === 0
              ? group.stockCount > 0
                ? 'Sin repuestos a la vista'
                : 'Sin repuestos todavía'
              : `${total} ${total === 1 ? 'repuesto' : 'repuestos'}`}
          </span>
        </div>
      </th>
    </tr>
  )
}
