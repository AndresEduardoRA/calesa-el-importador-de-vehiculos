'use client'

import { useMemo, useRef, useState } from 'react'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { PEDIDOS_COLUMNS } from '../../lib/pedidos-columns'
import { isSheetNavKey, nextRowIndex } from '../../lib/sheet-keys'
import type { PedidoGroup } from '../../types'
import { PedidoCell } from './pedido-cell'
import { PedidoGroupHeader } from './pedido-group-header'

/** Fondo de una celda fija: opaco, para que lo que se desplaza no se vea debajo. */
const STICKY_BG =
  'bg-(--color-surface) group-hover:bg-(--color-surface-2) group-data-[selected=true]:bg-[color-mix(in_srgb,var(--color-copper)_12%,var(--color-surface))]'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

/**
 * La hoja: una tabla densa con las columnas del Excel, en su orden
 * (`PEDIDOS_COLUMNS`), y una fila separadora por vehículo. **Presentacional**: la
 * selección y el movimiento por lote son de `PedidosScreen`.
 *
 * Es una `<table>` propia y no `DataTable`/`TableCell`: esos primitivos fijan
 * `px-4 py-3`, que es el aire de un listado, no la densidad de una hoja de
 * cálculo; y `DataTable` no puede intercalar filas separadoras. El lenguaje
 * visual sí es el de las tablas de logística (cabecera `paper-soft` en
 * mayúsculas chicas, divisores `line/60`, `tabular` en los números).
 *
 * **Teclado** (la hoja se trabaja sin soltar el teclado): cada repuesto es una
 * fila enfocable con un solo punto de tabulación (`tabindex` itinerante). ↑ ↓
 * Inicio Fin Re Pág Av Pág se mueven entre repuestos —se saltan las filas
 * separadoras—, Espacio selecciona y Esc limpia la selección. Los checkboxes
 * quedan fuera del orden de tabulación: el foco vive en la fila.
 *
 * **Scroll**: la tabla se desplaza DENTRO de su contenedor (`overflow-x-auto`),
 * nunca la página; el contenedor es `min-w-0` hasta la raíz para que el ancho de
 * las columnas no ensanche el layout.
 */
export function PedidosSheet({
  groups,
  selectable,
  selected,
  onToggleItem,
  onToggleItems,
  onClearSelection,
}: {
  groups: PedidoGroup[]
  selectable: boolean
  selected: ReadonlySet<string>
  onToggleItem: (id: string) => void
  onToggleItems: (ids: string[], checked: boolean) => void
  onClearSelection: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  // La URL de esta pantalla (filtros, página), para volver tal cual desde el
  // detalle del proyecto.
  const returnTo = useCurrentReturnTo()
  const [activeId, setActiveId] = useState<string | null>(null)

  const itemIds = useMemo(
    () => groups.flatMap((g) => g.items.map((i) => i.id)),
    [groups],
  )
  const firstId = itemIds[0] ?? null
  // Si la fila activa ya no está (otra página, otro filtro), el punto de
  // tabulación vuelve a la primera.
  const tabId = activeId && itemIds.includes(activeId) ? activeId : firstId

  const columnCount = PEDIDOS_COLUMNS.length + (selectable ? 1 : 0)
  const allSelected =
    itemIds.length > 0 && itemIds.every((id) => selected.has(id))

  function focusRow(index: number) {
    const rows =
      containerRef.current?.querySelectorAll<HTMLElement>('tr[data-item-row]')
    const row = rows?.[index]
    if (row) {
      row.focus()
      row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' && selected.size > 0) {
      onClearSelection()
      return
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>(
      'tr[data-item-row]',
    )
    // Sólo cuando el foco está en una fila: Espacio o una flecha dentro de un
    // control (un checkbox, un enlace) conservan su comportamiento.
    if (!row || e.target !== row) {
      return
    }
    const id = row.dataset['itemId']
    if (isSheetNavKey(e.key)) {
      e.preventDefault()
      const current = id ? itemIds.indexOf(id) : -1
      focusRow(nextRowIndex(e.key, current, itemIds.length))
    } else if (e.key === ' ' && selectable && id) {
      e.preventDefault()
      onToggleItem(id)
    }
  }

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Hoja de repuestos"
      onKeyDown={handleKeyDown}
      className="card min-w-0 p-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
              {selectable && (
                <th
                  scope="col"
                  className="sticky left-0 z-[1] w-10 min-w-10 bg-(--color-paper-soft) px-2.5 py-2"
                >
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => onToggleItems(itemIds, e.target.checked)}
                    aria-label="Seleccionar todos los repuestos de la página"
                    className="h-3.5 w-3.5 accent-(--color-copper)"
                  />
                </th>
              )}
              {PEDIDOS_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`${HEAD_CELL} ${col.width} ${
                    col.kind === 'number' || col.kind === 'money'
                      ? 'text-right'
                      : ''
                  } ${
                    col.sticky
                      ? `sticky z-[1] bg-(--color-paper-soft) ${selectable ? 'left-10' : 'left-0'}`
                      : ''
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>

          {groups.map((group) => (
            <tbody key={group.projectId}>
              <PedidoGroupHeader
                group={group}
                columnCount={columnCount}
                selectable={selectable}
                projectHref={withReturnTo(
                  `/repuestos/proyectos/${group.projectId}`,
                  returnTo,
                )}
                selectedCount={
                  group.items.filter((i) => selected.has(i.id)).length
                }
                onToggle={(checked) =>
                  onToggleItems(
                    group.items.map((i) => i.id),
                    checked,
                  )
                }
              />
              {group.items.map((item) => {
                const isSelected = selected.has(item.id)
                return (
                  <tr
                    key={item.id}
                    data-item-row
                    data-item-id={item.id}
                    data-selected={isSelected}
                    tabIndex={item.id === tabId ? 0 : -1}
                    onFocus={() => setActiveId(item.id)}
                    className={`group border-b border-(--color-line)/60 outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-(--color-copper) ${
                      isSelected
                        ? 'bg-[color-mix(in_srgb,var(--color-copper)_12%,transparent)]'
                        : 'hover:bg-(--color-surface-2)'
                    }`}
                  >
                    {selectable && (
                      <td
                        className={`sticky left-0 z-[1] w-10 min-w-10 px-2.5 py-1.5 ${STICKY_BG}`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          tabIndex={-1}
                          onChange={() => onToggleItem(item.id)}
                          aria-label={`Seleccionar ${item.description}`}
                          className="h-3.5 w-3.5 accent-(--color-copper)"
                        />
                      </td>
                    )}
                    {PEDIDOS_COLUMNS.map((col) => (
                      <td
                        key={col.key}
                        className={`px-2.5 py-1.5 align-top text-(--color-ink) ${col.width} ${
                          col.kind === 'number' || col.kind === 'money'
                            ? 'text-right'
                            : col.kind === 'text'
                              ? ''
                              : 'whitespace-nowrap'
                        } ${
                          col.sticky
                            ? `sticky z-[1] ${selectable ? 'left-10' : 'left-0'} ${STICKY_BG}`
                            : ''
                        }`}
                      >
                        <PedidoCell
                          column={col}
                          item={item}
                          openHref={withReturnTo(
                            `/repuestos/proyectos/${group.projectId}?item=${item.id}`,
                            returnTo,
                          )}
                        />
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </div>

      <p className="m-0 border-t border-(--color-line) bg-(--color-paper-soft) px-2.5 py-1.5 text-[11px] text-(--color-ink-faint)">
        Teclado: ↑ ↓ para moverte entre repuestos
        {selectable ? ' · Espacio para seleccionar · Esc para limpiar' : ''}
      </p>
    </div>
  )
}
