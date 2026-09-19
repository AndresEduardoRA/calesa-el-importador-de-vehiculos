'use client'

import { useRef } from 'react'
import { usePointerGesture } from '@/hooks/use-pointer-gesture'
import { moveFixedRowToIndex } from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  moveGroupToIndex,
  moveItemRowToIndex,
} from '@/features/cotizaciones/lib/card-templates/groups'
import {
  addressesEqual,
  addressKey,
  labelOf,
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'

export interface RowRect {
  address: NodeAddress
  top: number
  height: number
}

interface BlockSegment {
  block: NodeAddress
  top: number
  height: number
  rows: RowRect[]
}

function segmentByBlock(rows: RowRect[]): BlockSegment[] {
  const segments: BlockSegment[] = []
  for (const row of rows) {
    const block = parentAddress(row.address)
    if (!block) {
      continue
    }
    const last = segments[segments.length - 1]
    if (last && addressesEqual(last.block, block)) {
      last.height = row.top + row.height - last.top
      last.rows.push(row)
      continue
    }
    segments.push({ block, top: row.top, height: row.height, rows: [row] })
  }
  return segments
}

/** El índice de una fila dentro de su arreglo COMPLETO (incluidas las
 *  ocultas: `layoutOf` sólo emite las visibles, pero `moveXToIndex` opera
 *  sobre el arreglo entero — un target hallado entre dos ocultas sigue
 *  quedando bien ubicado). */
function fullRowIndex(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): number {
  if (address.kind === 'fixed-row') {
    const rows =
      address.section === 'totals'
        ? definition.totals.rows
        : definition[address.section]
    return rows.findIndex((r) => r.id === address.rowId)
  }
  if (address.kind === 'item-row') {
    const group = definition.groups.find((g) => g.id === address.groupId)
    return group?.rows.findIndex((r) => r.id === address.rowId) ?? -1
  }
  return -1
}

function moveRowToIndex(
  definition: QuoteCardDefinition,
  address: NodeAddress,
  targetIndex: number,
): QuoteCardDefinition {
  if (address.kind === 'fixed-row') {
    return moveFixedRowToIndex(
      definition,
      address.section,
      address.rowId,
      targetIndex,
    )
  }
  if (address.kind === 'item-row') {
    return moveItemRowToIndex(
      definition,
      address.groupId,
      address.rowId,
      targetIndex,
    )
  }
  return definition
}

function hitTestIndex(refs: (HTMLElement | null)[], clientY: number): number {
  for (let i = 0; i < refs.length; i++) {
    const rect = refs[i]?.getBoundingClientRect()
    if (rect && clientY >= rect.top && clientY <= rect.bottom) {
      return i
    }
  }
  return -1
}

interface RowDragState {
  address: NodeAddress
  refs: (HTMLElement | null)[]
  /** Evoluciona en cada `onMove` — nunca se lee `definition` (el prop) a
   *  mitad de gesto, así el resultado no depende de si React ya renderizó
   *  la vista previa anterior (mismo motivo que en `column-ruler.tsx`). */
  current: QuoteCardDefinition
  changed: boolean
}

interface GroupDragState {
  groupId: string
  refs: (HTMLElement | null)[]
  current: QuoteCardDefinition
  changed: boolean
}

/**
 * A la izquierda de la tarjeta (§4.a): una barra por bloque (encabezado,
 * cada grupo, totales, pie) y un marcador por fila dentro de ese bloque.
 * Arrastrar (§4.f, commit 9 de §14): una fila de ítem sólo se mueve DENTRO
 * de su grupo, una fila fija dentro de su bloque (el hit-test nunca sale
 * de los `refs` de su propio segmento); la barra de grupo reordena grupos
 * entre sí. Mismo `usePointerGesture` que el resto del repo, con hit-test
 * contra los rectángulos EN VIVO de los propios marcadores — igual que
 * `use-flow-drag-group.ts`: al reordenar, el marcador que cae en cada
 * posición cambia, así que el próximo cruce ya compara contra el nuevo
 * orden. Soltar despacha una sola definición final (`onCommitDefinition`);
 * si no hubo ningún cruce, no despacha nada — "un arrastre es un paso" y
 * "soltar en el lugar no gasta paso" (§5).
 */
export function RowGutter({
  definition,
  rows,
  selection,
  onSelect,
  onContextMenu,
  onPreviewDefinition,
  onCommitDefinition,
  announce,
}: {
  definition: QuoteCardDefinition
  rows: RowRect[]
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  onContextMenu?: (address: NodeAddress, x: number, y: number) => void
  onPreviewDefinition?: (definition: QuoteCardDefinition | null) => void
  onCommitDefinition?: (
    definition: QuoteCardDefinition,
    moved: NodeAddress,
  ) => void
  announce?: (message: string) => void
}) {
  const segments = segmentByBlock(rows)
  const rowRefs = useRef<Map<string, (HTMLElement | null)[]>>(new Map())
  const blockRefs = useRef<(HTMLElement | null)[]>([])
  const groupBlocks = segments.filter((s) => s.block.kind === 'group')

  const onRowPointerDown = usePointerGesture<RowDragState>({
    onStart: (e) => {
      const target = e.currentTarget as HTMLElement
      // `usePointerGesture` hace `preventDefault()` en el pointerdown (para
      // bloquear el scroll táctil) — eso también suprime el foco por click
      // que el navegador daría de otro modo, y sin foco en un descendiente
      // del lienzo `Alt+↑/↓` (§6) no tiene a quién burbujear. Se restaura a
      // mano.
      target.focus()
      const address = JSON.parse(target.dataset.rowAddress!) as NodeAddress
      const blockKey = addressKey(parentAddress(address)!)
      return {
        address,
        refs: rowRefs.current.get(blockKey) ?? [],
        current: definition,
        changed: false,
      }
    },
    onMove: (e, s) => {
      const targetIdx = hitTestIndex(s.refs, e.clientY)
      const targetEl = targetIdx === -1 ? null : s.refs[targetIdx]
      const targetAddressRaw = targetEl?.dataset.rowAddress
      if (!targetAddressRaw) {
        return s
      }
      const targetAddress = JSON.parse(targetAddressRaw) as NodeAddress
      if (addressesEqual(targetAddress, s.address)) {
        return s
      }
      const targetFullIndex = fullRowIndex(s.current, targetAddress)
      if (targetFullIndex === -1) {
        return s
      }
      const next = moveRowToIndex(s.current, s.address, targetFullIndex)
      if (next === s.current) {
        return s
      }
      onPreviewDefinition?.(next)
      return { ...s, current: next, changed: true }
    },
    onEnd: (s) => {
      onPreviewDefinition?.(null)
      if (s.changed) {
        onCommitDefinition?.(s.current, s.address)
        announce?.(`«${labelOf(s.current, s.address)}» movida.`)
      }
    },
  })

  const onGroupPointerDown = usePointerGesture<GroupDragState>({
    onStart: (e) => {
      const target = e.currentTarget as HTMLElement
      target.focus() // mismo motivo que en `onRowPointerDown`.
      return {
        groupId: target.dataset.groupId!,
        refs: blockRefs.current,
        current: definition,
        changed: false,
      }
    },
    onMove: (e, s) => {
      const targetIdx = hitTestIndex(s.refs, e.clientY)
      const targetGroupId =
        targetIdx === -1 ? undefined : s.refs[targetIdx]?.dataset.groupId
      if (!targetGroupId || targetGroupId === s.groupId) {
        return s
      }
      const targetIndex = s.current.groups.findIndex(
        (g) => g.id === targetGroupId,
      )
      if (targetIndex === -1) {
        return s
      }
      const next = moveGroupToIndex(s.current, s.groupId, targetIndex)
      if (next === s.current) {
        return s
      }
      onPreviewDefinition?.(next)
      return { ...s, current: next, changed: true }
    },
    onEnd: (s) => {
      onPreviewDefinition?.(null)
      if (s.changed) {
        const address: NodeAddress = { kind: 'group', groupId: s.groupId }
        onCommitDefinition?.(s.current, address)
        announce?.(`Grupo «${labelOf(s.current, address)}» movido.`)
      }
    },
  })

  return (
    <div className="relative w-7 shrink-0">
      {segments.map((segment) => {
        const isGroup = segment.block.kind === 'group'
        const groupIndex = isGroup
          ? groupBlocks.findIndex(
              (s) => addressKey(s.block) === addressKey(segment.block),
            )
          : -1
        return (
          <div key={addressKey(segment.block)}>
            <button
              type="button"
              ref={(el) => {
                if (groupIndex !== -1) {
                  blockRefs.current[groupIndex] = el
                }
              }}
              data-address-key={addressKey(segment.block)}
              data-group-id={
                segment.block.kind === 'group' ? segment.block.groupId : ''
              }
              onClick={() => onSelect(segment.block)}
              {...(isGroup ? { onPointerDown: onGroupPointerDown } : {})}
              onContextMenu={(e) => {
                if (!onContextMenu) {
                  return
                }
                e.preventDefault()
                onContextMenu(segment.block, e.clientX, e.clientY)
              }}
              title="Seleccionar bloque"
              className={cn(
                'absolute left-0 w-1.5 rounded-full',
                isGroup && 'touch-none cursor-grab',
                addressesEqual(segment.block, selection)
                  ? 'bg-(--color-copper)'
                  : 'bg-(--color-line-strong) hover:bg-(--color-copper)',
              )}
              style={{ top: segment.top, height: segment.height }}
            />
            {segment.rows.map((row, rowIndex) => (
              <button
                key={addressKey(row.address)}
                type="button"
                ref={(el) => {
                  const blockKey = addressKey(segment.block)
                  const list = rowRefs.current.get(blockKey) ?? []
                  list[rowIndex] = el
                  rowRefs.current.set(blockKey, list)
                }}
                data-address-key={addressKey(row.address)}
                data-row-address={JSON.stringify(row.address)}
                onClick={() => onSelect(row.address)}
                onPointerDown={onRowPointerDown}
                onContextMenu={(e) => {
                  if (!onContextMenu) {
                    return
                  }
                  e.preventDefault()
                  onContextMenu(row.address, e.clientX, e.clientY)
                }}
                title="Seleccionar fila"
                className={cn(
                  'absolute left-3 h-4 w-4 touch-none rounded-full border text-[8px]',
                  addressesEqual(row.address, selection)
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) bg-(--color-surface) hover:border-(--color-copper)',
                )}
                style={{ top: row.top + row.height / 2 - 8 }}
              >
                ⠿
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}
