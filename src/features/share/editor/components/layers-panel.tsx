'use client'

import {
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Circle,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Lock,
  Square,
  Type,
  Unlock,
} from 'lucide-react'
import type { LayerMove } from '../lib/doc'
import type { EditorNode } from '../types'

function nodeIcon(node: EditorNode): React.ReactNode {
  switch (node.type) {
    case 'text':
      return <Type size={13} />
    case 'photo':
    case 'logo':
      return <ImageIcon size={13} />
    case 'quote-card':
      return <FileText size={13} />
    case 'shape':
      return node.shape === 'ellipse' ? (
        <Circle size={13} />
      ) : (
        <Square size={13} />
      )
  }
}

function nodeLabel(node: EditorNode): string {
  switch (node.type) {
    case 'text':
      return node.text.split('\n')[0]?.slice(0, 24) || 'Texto'
    case 'photo':
      return 'Foto'
    case 'logo':
      return 'Logo'
    case 'quote-card':
      return 'Tarjeta de cotización'
    case 'shape':
      return node.shape === 'ellipse' ? 'Elipse' : 'Rectángulo'
  }
}

/**
 * Lista de capas. Se pinta al revés que el documento: el índice 0 del array es
 * el fondo, pero en un panel de capas lo de delante va arriba.
 */
export function LayersPanel({
  nodes,
  selectedId,
  onSelect,
  onReorder,
  onToggleHidden,
  onToggleLocked,
}: {
  nodes: EditorNode[]
  selectedId: string | null
  onSelect: (id: string) => void
  onReorder: (id: string, move: LayerMove) => void
  onToggleHidden: (id: string) => void
  onToggleLocked: (id: string) => void
}) {
  if (nodes.length === 0) {
    return (
      <p className="text-xs text-(--color-ink-faint)">
        El lienzo está vacío. Añade un elemento.
      </p>
    )
  }

  return (
    <ul className="space-y-1">
      {[...nodes].reverse().map((node) => {
        const isSelected = node.id === selectedId
        return (
          <li
            key={node.id}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 ${
              isSelected
                ? 'border-(--color-copper) bg-(--color-copper-soft)'
                : 'border-(--color-line) bg-(--color-surface-2)'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(node.id)}
              className={`flex min-w-0 flex-1 items-center gap-2 text-left text-xs ${
                node.hidden ? 'text-(--color-ink-faint)' : 'text-(--color-ink)'
              }`}
            >
              <span className="shrink-0 text-(--color-ink-faint)">
                {nodeIcon(node)}
              </span>
              <span className="truncate">{nodeLabel(node)}</span>
            </button>

            <LayerButton
              title={node.hidden ? 'Mostrar' : 'Ocultar'}
              onClick={() => onToggleHidden(node.id)}
            >
              {node.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
            </LayerButton>
            <LayerButton
              title={node.locked ? 'Desbloquear' : 'Bloquear'}
              onClick={() => onToggleLocked(node.id)}
            >
              {node.locked ? <Lock size={13} /> : <Unlock size={13} />}
            </LayerButton>

            <LayerButton
              title="Traer al frente"
              onClick={() => onReorder(node.id, 'front')}
            >
              <ChevronsUp size={13} />
            </LayerButton>
            <LayerButton title="Subir" onClick={() => onReorder(node.id, 'up')}>
              <ChevronUp size={13} />
            </LayerButton>
            <LayerButton
              title="Bajar"
              onClick={() => onReorder(node.id, 'down')}
            >
              <ChevronDown size={13} />
            </LayerButton>
            <LayerButton
              title="Enviar al fondo"
              onClick={() => onReorder(node.id, 'back')}
            >
              <ChevronsDown size={13} />
            </LayerButton>
          </li>
        )
      })}
    </ul>
  )
}

function LayerButton({
  title,
  onClick,
  children,
}: {
  title: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="shrink-0 rounded p-0.5 text-(--color-ink-faint) hover:bg-(--color-surface-3) hover:text-(--color-ink)"
    >
      {children}
    </button>
  )
}
