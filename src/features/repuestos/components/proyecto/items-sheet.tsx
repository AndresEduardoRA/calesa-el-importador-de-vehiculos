'use client'

import { useMemo, useRef } from 'react'
import { PanelRightOpen } from 'lucide-react'
import type { ItemDocumentSummary } from '../../lib/item-documents'
import { itemField, type ItemFieldValue } from '../../lib/item-fields'
import { PEDIDOS_COLUMNS } from '../../lib/pedidos-columns'
import { isGridKey, moveFrom } from '../../lib/sheet-grid'
import type {
  ItemOptions,
  PartTransition,
  PedidoState,
  ProjectItem,
} from '../../types'
import { AddItemRow } from './add-item-row'
import { DocumentIndicator } from './documentos'
import { ItemFieldCell } from './item-field-cell'
import { StateCell } from './state-cell'

/** Fondo de una celda fija: opaco, para que lo que se desplaza no se vea debajo. */
const STICKY_BG = 'bg-(--color-surface) group-hover:bg-(--color-surface-2)'

const HEAD_CELL =
  'px-2.5 py-2 text-left text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap uppercase'

/** Un selector de DOM para la celda (fila, columna) de la grilla. */
function cellSelector(row: number, col: number): string {
  return `[data-cell][data-row="${row}"][data-col="${col}"]`
}

/**
 * La hoja de los repuestos de **un** proyecto: las mismas columnas y en el mismo
 * orden que la de `/repuestos` (`PEDIDOS_COLUMNS`, una sola lista), pero
 * **editable como el Excel**.
 *
 *  · **Celda por celda**: Enter, F2 o un clic abren una celda (teclear un
 *    carácter también); **Tab** pasa a la de al lado, **Enter** baja por la
 *    columna, las flechas se mueven; **Esc** cancela; **se guarda al salir de la
 *    celda**. Ese comportamiento es de cada celda (`ItemFieldCell`); acá sólo se
 *    mueve el foco (`lib/sheet-grid`).
 *  · **Los selectores** salen de los catálogos, los puertos y los contactos por
 *    propósito (`options`).
 *  · **La fase no es una celda que se edita**: `StateCell` llama a
 *    `change_part_item_state` y muestra el motivo si la base la rechaza.
 *  · **Una fila nueva al final** agrega un repuesto (`AddItemRow`).
 *  · Sin `parts.project.write` todo es de sólo lectura; sin `parts.item.advance`
 *    la fase no se mueve.
 *  · **Documentos (B6)**: junto al botón de abrir, un clip con cuántos requisitos
 *    de documento de la próxima fase ya se cumplen («1/2»). No es una columna de
 *    datos —`PEDIDOS_COLUMNS` sigue siendo la lista del Excel—: es un indicador
 *    por repuesto que abre el drawer, donde se sube.
 *
 * **A 390 px la tabla se desplaza dentro de su contenedor**, nunca la página
 * (`overflow-x-auto`, y `min-w-0` hasta la raíz del layout). El botón de abrir y
 * la columna del repuesto quedan fijos (`sticky`) al desplazar de lado.
 *
 * Presentacional: guardar, mover, agregar y abrir el drawer son del dueño del
 * estado (`ProjectWorkspace`).
 */
export function ItemsSheet({
  items,
  states,
  transitions,
  options,
  canEdit,
  canAdvance,
  movingIds,
  documentSummaries,
  onOpenItem,
  onSaveField,
  onInvalid,
  onMove,
  onAdd,
}: {
  items: readonly ProjectItem[]
  states: readonly PedidoState[]
  transitions: readonly PartTransition[]
  options: ItemOptions
  canEdit: boolean
  canAdvance: boolean
  /** Repuestos con un cambio de fase en vuelo. */
  movingIds: ReadonlySet<string>
  /** El indicador de documentos de cada repuesto (`itemId` → resumen). */
  documentSummaries: ReadonlyMap<string, ItemDocumentSummary>
  onOpenItem: (itemId: string) => void
  onSaveField: (itemId: string, key: string, value: ItemFieldValue) => void
  onInvalid: (message: string) => void
  onMove: (itemId: string, toStateId: string) => void
  onAdd: (description: string, stateId: string | null) => Promise<boolean>
}) {
  const containerRef = useRef<HTMLDivElement>(null)

  const stateById = useMemo(
    () => new Map(states.map((s) => [s.id, s])),
    [states],
  )
  const initialStates = useMemo(
    () => states.filter((s) => s.isInitial && s.isActive),
    [states],
  )
  const reachableFrom = useMemo(() => {
    const map = new Map<string, PedidoState[]>()
    for (const t of transitions) {
      const to = stateById.get(t.toStateId)
      if (!to || !to.isActive) {
        continue
      }
      const list = map.get(t.fromStateId) ?? []
      list.push(to)
      map.set(t.fromStateId, list)
    }
    return map
  }, [transitions, stateById])

  const columnCount = PEDIDOS_COLUMNS.length + 1

  /**
   * Mueve el foco **ahora** si el destino ya existe (otra celda, que está en
   * vista: no hace falta esperar a que ésta se cierre, y un Tab o una flecha
   * repetidos tienen que encontrar el foco donde lo dejó el anterior) y, si no
   * existe todavía (la propia celda, que sigue abierta hasta que se confirme),
   * después de que React la cierre.
   */
  function focusCell(find: (root: HTMLElement) => HTMLElement | null) {
    const root = containerRef.current
    if (!root) {
      return
    }
    const now = find(root)
    if (now) {
      now.focus()
      return
    }
    setTimeout(() => {
      const later = containerRef.current ? find(containerRef.current) : null
      later?.focus()
    }, 0)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const root = containerRef.current
    const target = e.target as HTMLElement
    if (!root || e.ctrlKey || e.metaKey || e.altKey) {
      return
    }

    // Desde la fila de «agregar», ↑ sube a la primera celda del último repuesto.
    if (target.matches('[data-add-input]')) {
      if (e.key === 'ArrowUp' && items.length > 0) {
        e.preventDefault()
        const last = items.length - 1
        focusCell((r) => r.querySelector(`${cellSelector(last, 0)} button`))
      }
      return
    }

    const cell = target.closest<HTMLElement>('[data-cell][data-row]')
    if (!cell || !isGridKey(e.key)) {
      return
    }
    const editing = target.matches('input, select, textarea')
    const onButton = target.matches('button')
    if (!editing && !onButton) {
      return
    }
    // Editando, sólo Tab y Enter navegan: las flechas son del campo (cursor,
    // opciones). En un botón, Enter lo abre (comportamiento nativo).
    if (editing && e.key !== 'Tab' && e.key !== 'Enter') {
      return
    }
    if (onButton && e.key === 'Enter') {
      return
    }

    e.preventDefault()
    const pos = {
      row: Number(cell.dataset['row']),
      col: Number(cell.dataset['col']),
    }
    const move = moveFrom(
      pos,
      e.key,
      e.shiftKey,
      items.length,
      PEDIDOS_COLUMNS.length,
      (row, col) =>
        root.querySelector(`${cellSelector(row, col)} button`) != null,
    )

    if (move.kind === 'cell') {
      focusCell((r) =>
        r.querySelector(`${cellSelector(move.row, move.col)} button`),
      )
    } else if (move.kind === 'add') {
      focusCell((r) => r.querySelector('[data-add-input]'))
    } else if (move.kind === 'open') {
      focusCell((r) => r.querySelector(`[data-open-row="${move.row}"]`))
    } else if (editing) {
      // Sin adónde ir (la primera celda con Shift+Tab): la celda se confirma y el
      // foco vuelve a su botón.
      focusCell((r) =>
        r.querySelector(`${cellSelector(pos.row, pos.col)} button`),
      )
    }
  }

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Repuestos del proyecto"
      onKeyDown={handleKeyDown}
      className="card min-w-0 p-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
              <th
                scope="col"
                className="sticky left-0 z-[1] w-16 min-w-16 bg-(--color-paper-soft) px-1 py-2"
              >
                <span className="sr-only">Abrir</span>
              </th>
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
                      ? 'sticky left-16 z-[1] bg-(--color-paper-soft)'
                      : ''
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item, row) => {
              const state = stateById.get(item.stateId)
              const moving = movingIds.has(item.id)
              const docSummary = documentSummaries.get(item.id)
              return (
                <tr
                  key={item.id}
                  data-item-row
                  data-item-id={item.id}
                  className={`group border-b border-(--color-line)/60 hover:bg-(--color-surface-2) ${
                    moving ? 'opacity-60' : ''
                  }`}
                >
                  <td
                    className={`sticky left-0 z-[1] w-16 min-w-16 px-1 py-1 align-top ${STICKY_BG}`}
                  >
                    <div className="flex items-start">
                      <button
                        type="button"
                        data-open-row={row}
                        aria-label={`Abrir ${String(item.values.description)}`}
                        title="Abrir el repuesto"
                        onClick={() => onOpenItem(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowRight') {
                            e.preventDefault()
                            focusCell((r) =>
                              r.querySelector(`${cellSelector(row, 0)} button`),
                            )
                          }
                        }}
                        className="flex h-8 w-7 items-center justify-center rounded-md text-(--color-ink-faint) outline-none hover:bg-(--color-paper-soft) hover:text-(--color-copper) focus-visible:ring-2 focus-visible:ring-(--color-copper)"
                      >
                        <PanelRightOpen size={14} aria-hidden />
                      </button>
                      {docSummary && (
                        <DocumentIndicator
                          summary={docSummary}
                          itemName={String(item.values.description)}
                          onOpen={() => onOpenItem(item.id)}
                        />
                      )}
                    </div>
                  </td>

                  {PEDIDOS_COLUMNS.map((col, c) => {
                    const def = col.field ? itemField(col.field) : null
                    return (
                      <td
                        key={col.key}
                        className={`px-1 py-1 align-top ${col.width} ${
                          col.kind === 'money' ? 'text-right' : ''
                        } ${col.sticky ? `sticky left-16 z-[1] ${STICKY_BG}` : ''}`}
                      >
                        {col.kind === 'state' ? (
                          <div
                            data-cell
                            data-field="state"
                            data-row={row}
                            data-col={c}
                          >
                            {state ? (
                              <StateCell
                                current={state}
                                reachable={
                                  reachableFrom.get(item.stateId) ?? []
                                }
                                canMove={canAdvance}
                                pending={moving}
                                onMove={(to) => onMove(item.id, to)}
                              />
                            ) : (
                              <span className="px-2 py-1">—</span>
                            )}
                          </div>
                        ) : def ? (
                          <ItemFieldCell
                            def={def}
                            value={item.values[def.key]}
                            options={def.source ? options[def.source] : []}
                            variant="cell"
                            editable={canEdit}
                            nav={{ row, col: c }}
                            onSave={(value) =>
                              onSaveField(item.id, def.key, value)
                            }
                            onInvalid={onInvalid}
                          />
                        ) : null}
                      </td>
                    )
                  })}
                </tr>
              )
            })}

            {items.length === 0 && !canEdit && (
              <tr>
                <td
                  colSpan={columnCount}
                  className="px-4 py-6 text-center text-(--color-ink-soft)"
                >
                  Este proyecto todavía no tiene repuestos.
                </td>
              </tr>
            )}

            {canEdit && (
              <AddItemRow
                columnCount={columnCount}
                initialStates={initialStates}
                onAdd={onAdd}
              />
            )}
          </tbody>
        </table>
      </div>

      <p className="m-0 border-t border-(--color-line) bg-(--color-paper-soft) px-2.5 py-1.5 text-[11px] text-(--color-ink-faint)">
        {canEdit
          ? 'Enter o clic para editar una celda · Tab y Enter avanzan · Esc cancela · se guarda al salir de la celda'
          : 'Sólo lectura: editar repuestos pide el permiso de editar proyectos.'}
      </p>
    </div>
  )
}
