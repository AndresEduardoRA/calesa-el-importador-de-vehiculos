'use client'

import { Trash2 } from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { EditorNode, NodePatch } from '../types'

const NODE_LABEL: Record<EditorNode['type'], string> = {
  text: 'Texto',
  photo: 'Foto',
  logo: 'Logo',
  'quote-card': 'Tarjeta',
  shape: 'Forma',
}

/** Edita el nodo seleccionado. Sin selección no pinta nada. */
export function InspectorPanel({
  node,
  onChange,
  onRemove,
}: {
  node: EditorNode | null
  onChange: (patch: NodePatch) => void
  onRemove: () => void
}) {
  if (!node) {
    return (
      <p className="text-xs text-(--color-ink-faint)">
        Selecciona un elemento del lienzo para editarlo.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="label mb-0">{NODE_LABEL[node.type]}</p>
        <button
          type="button"
          onClick={onRemove}
          className="btn btn-icon-danger"
          title="Eliminar elemento"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {node.type === 'text' && (
        <>
          <label className="block">
            <span className="label">Contenido</span>
            <textarea
              className="textarea w-full"
              rows={3}
              value={node.text}
              onChange={(e) => onChange({ text: e.target.value })}
            />
          </label>

          <NumberField
            label="Tamaño de fuente"
            value={node.fontSize}
            min={8}
            max={400}
            onChange={(fontSize) => onChange({ fontSize })}
          />

          <div>
            <span className="label">Alineación</span>
            <SegmentedControl
              size="sm"
              value={node.align}
              onChange={(align) =>
                onChange({ align: align as 'left' | 'center' | 'right' })
              }
              options={[
                { value: 'left', label: 'Izq.' },
                { value: 'center', label: 'Centro' },
                { value: 'right', label: 'Der.' },
              ]}
            />
          </div>

          <div>
            <span className="label">Estilo</span>
            <SegmentedControl
              size="sm"
              value={node.fontStyle}
              onChange={(fontStyle) => onChange({ fontStyle })}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'bold', label: 'Negrita' },
                { value: 'italic', label: 'Cursiva' },
              ]}
            />
          </div>

          <div>
            <span className="label">Color</span>
            <ColorPicker
              size="sm"
              value={node.fill}
              onChange={(fill) => onChange({ fill })}
            />
          </div>
        </>
      )}

      {node.type === 'photo' && (
        <>
          <div>
            <span className="label">Ajuste</span>
            <SegmentedControl
              size="sm"
              value={node.fit}
              onChange={(fit) => onChange({ fit: fit as 'cover' | 'contain' })}
              options={[
                { value: 'cover', label: 'Recortar' },
                { value: 'contain', label: 'Completa' },
              ]}
            />
          </div>
          <NumberField
            label="Esquinas redondeadas"
            value={node.cornerRadius}
            min={0}
            max={400}
            onChange={(cornerRadius) => onChange({ cornerRadius })}
          />
        </>
      )}

      {node.type === 'shape' && (
        <>
          <div>
            <span className="label">Color</span>
            <ColorPicker
              size="sm"
              value={node.fill}
              onChange={(fill) => onChange({ fill })}
            />
          </div>
          {node.shape === 'rect' && (
            <NumberField
              label="Esquinas redondeadas"
              value={node.cornerRadius}
              min={0}
              max={400}
              onChange={(cornerRadius) => onChange({ cornerRadius })}
            />
          )}
        </>
      )}

      <div>
        <span className="label">
          Opacidad · {Math.round(node.opacity * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(node.opacity * 100)}
          onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })}
          className="w-full"
        />
      </div>
    </div>
  )
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        type="number"
        className="input w-full"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const next = Number(e.target.value)
          if (Number.isFinite(next)) {
            onChange(Math.min(max, Math.max(min, next)))
          }
        }}
      />
    </label>
  )
}
