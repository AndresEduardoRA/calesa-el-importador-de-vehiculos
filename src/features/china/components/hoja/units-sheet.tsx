'use client'

import Link from 'next/link'
import { StatePill } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { describeOrdinal } from '../../lib/unit-ordinal'
import type { ChinaState, ChinaUnitRow } from '../../types'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'
const CELL = 'px-2.5 py-2 align-middle'

/**
 * La hoja de unidades: una tabla densa con una fila por unidad (modelo, cliente, VIN, fase,
 * contenedor, naviera, salida y llegada estimada). **Presentacional**: la selección y el movimiento
 * por lote son de `UnitsScreen`.
 *
 * Es una `<table>` propia y no `DataTable`: el lenguaje visual es el de la hoja de pedidos de
 * Repuestos (cabecera `paper-soft` en mayúsculas chicas, divisores `line`, `tabular` en los
 * números). Se desplaza DENTRO de su contenedor (`overflow-x-auto`), nunca la página.
 *
 * El enlace a la ficha lleva `?returnTo=` con la URL de esta pantalla (filtros y página): «Volver»
 * desde la ficha la restaura tal cual.
 */
export function UnitsSheet({
  units,
  states,
  selectable,
  selected,
  onToggleUnit,
  onToggleAll,
}: {
  units: ChinaUnitRow[]
  states: ChinaState[]
  selectable: boolean
  selected: ReadonlySet<string>
  onToggleUnit: (id: string) => void
  onToggleAll: (ids: string[], checked: boolean) => void
}) {
  const returnTo = useCurrentReturnTo()
  const stateById = new Map(states.map((s) => [s.id, s]))
  const ids = units.map((u) => u.id)
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id))

  return (
    <div
      role="region"
      aria-label="Hoja de unidades"
      className="card min-w-0 p-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
              {selectable && (
                <th className={`${HEAD_CELL} w-9`}>
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todas las unidades de la página"
                    checked={allSelected}
                    onChange={(e) => onToggleAll(ids, e.target.checked)}
                  />
                </th>
              )}
              <th className={HEAD_CELL}>Unidad</th>
              <th className={HEAD_CELL}>Cliente</th>
              <th className={HEAD_CELL}>VIN</th>
              <th className={HEAD_CELL}>Fase</th>
              <th className={HEAD_CELL}>Contenedor</th>
              <th className={HEAD_CELL}>Naviera</th>
              <th className={HEAD_CELL}>Salida</th>
              <th className={HEAD_CELL}>Llegada est.</th>
            </tr>
          </thead>
          <tbody>
            {units.map((u) => {
              const state = stateById.get(u.stateId)
              const isSelected = selected.has(u.id)
              return (
                <tr
                  key={u.id}
                  data-unit-row
                  data-unit-id={u.id}
                  data-selected={isSelected}
                  className="border-b border-(--color-line)/60 last:border-b-0 hover:bg-(--color-surface-2) data-[selected=true]:bg-[color-mix(in_srgb,var(--color-copper)_12%,var(--color-surface))]"
                >
                  {selectable && (
                    <td className={CELL}>
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar ${u.modelLabel} de ${u.clientName}`}
                        checked={isSelected}
                        onChange={() => onToggleUnit(u.id)}
                      />
                    </td>
                  )}
                  <td className={`${CELL} min-w-40`}>
                    <Link
                      href={withReturnTo(`/china/unidades/${u.id}`, returnTo)}
                      className="font-medium text-(--color-ink) hover:text-(--color-copper-ink) hover:underline"
                    >
                      {u.modelLabel}
                    </Link>
                    {u.ordinal && u.ordinal.total > 1 && (
                      <span className="block text-[11.5px] whitespace-nowrap text-(--color-ink-faint)">
                        {describeOrdinal(u.ordinal)}
                      </span>
                    )}
                  </td>
                  <td className={CELL}>{u.clientName}</td>
                  <td className={`${CELL} tabular`}>{u.vin ?? '—'}</td>
                  <td className={CELL}>
                    <StatePill
                      name={state?.name ?? null}
                      color={state?.color}
                    />
                  </td>
                  <td className={`${CELL} tabular`}>
                    {u.transport.container ?? '—'}
                  </td>
                  <td className={CELL}>{u.transport.carrierName ?? '—'}</td>
                  <td className={`${CELL} tabular whitespace-nowrap`}>
                    {fmtDate(u.transport.departedAt)}
                  </td>
                  <td className={`${CELL} tabular whitespace-nowrap`}>
                    {fmtDate(u.transport.eta)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
