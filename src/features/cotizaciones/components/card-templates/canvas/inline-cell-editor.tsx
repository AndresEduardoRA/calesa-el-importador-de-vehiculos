'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { resolveCellStyle } from '@/features/cotizaciones/components/quote-card-template/style'
import { itemRoleStyleId } from '@/features/cotizaciones/components/quote-card-template/grid'
import {
  resolveAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { OverlayRect } from './canvas-overlay'

/** Encabezado ⇒ `header-meta` en la primera fila, `header-title` en el
 *  resto; cualquier otro bloque ⇒ `body` — la misma regla de
 *  `quote-card.tsx:308` (leída, nunca tocada: `git diff --exit-code` sobre
 *  `quote-card-template/` sigue vacío). */
function styleShapeFor(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): 'header-meta' | 'header-title' | 'body' {
  if (address.kind !== 'fixed-cell' || address.section !== 'header') {
    return 'body'
  }
  const rowIndex = definition.header.findIndex((r) => r.id === address.rowId)
  return rowIndex === 0 ? 'header-meta' : 'header-title'
}

/** El `styleId`/`override` de la celda que se está escribiendo — el mismo
 *  cálculo que ya hace cada inspector para su tipo (`ItemCellInspector`
 *  usa `itemRoleStyleId`, `PlainCellInspector` usa `cell.style`). */
function cellStyleOf(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): CSSProperties {
  const node = resolveAddress(definition, address)
  if (!node) {
    return {}
  }
  if (node.kind === 'item-cell') {
    return resolveCellStyle(
      definition,
      itemRoleStyleId(node.columnId),
      node.cell.override,
      node.cell.content.kind,
      'body',
    )
  }
  if (
    node.kind === 'fixed-cell' ||
    node.kind === 'group-aside' ||
    node.kind === 'totals-aside'
  ) {
    return resolveCellStyle(
      definition,
      node.cell.style,
      node.cell.override,
      node.cell.content.kind,
      styleShapeFor(definition, address),
    )
  }
  return {}
}

/**
 * Escribir en el lugar (docs/rediseno/plantillas-tarjeta-plan.md §4.e,
 * commit 8 de §14): un `<textarea>` posicionado en la capa exactamente
 * sobre el `<td>`, con la tipografía que le daría `resolveCellStyle` —
 * mismo helper del renderer, nunca reimplementado. Controlado desde
 * afuera: cada tecla ya escribió en la definición real (así la tarjeta de
 * abajo se actualiza en vivo, §4.e); este componente sólo decide CUÁNDO
 * confirmar/cancelar/saltar de celda.
 */
export function InlineCellEditor({
  definition,
  address,
  rect,
  value,
  onChange,
  onConfirm,
  onCancel,
  onTab,
}: {
  definition: QuoteCardDefinition
  address: NodeAddress
  rect: OverlayRect
  value: string
  onChange: (text: string) => void
  onConfirm: () => void
  onCancel: () => void
  onTab: (direction: 'next' | 'previous') => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    el.focus()
    el.select()
    // Enfoca y selecciona una sola vez, al entrar a escribir.
  }, [])

  const style = cellStyleOf(definition, address)

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onConfirm}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          onConfirm()
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onCancel()
          return
        }
        if (e.key === 'Tab') {
          e.preventDefault()
          onTab(e.shiftKey ? 'previous' : 'next')
        }
      }}
      aria-label={`Escribiendo: ${value || '(vacío)'}`}
      className="pointer-events-auto absolute resize-none border-none outline-none ring-2 ring-(--color-copper) ring-offset-1 ring-offset-(--color-white)"
      style={{
        ...style,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        // Lavado copper (§9.b) SOBRE el fondo propio de la celda, no en vez
        // de él: el textarea flota encima del `<td>` real (decisión 1 del
        // plan), que sigue actualizándose en vivo detrás — si el fondo
        // fuera sólo `--color-copper-soft` (semitransparente), ese texto
        // interpolado se transparentaría por debajo del texto crudo que
        // muestra el `<textarea>`, "doble visión". Dos capas en el MISMO
        // fondo lo evitan sin tapar el lavado.
        background: `linear-gradient(var(--color-copper-soft), var(--color-copper-soft)), ${style.background ?? '#ffffff'}`,
        border: 'none',
      }}
    />
  )
}
