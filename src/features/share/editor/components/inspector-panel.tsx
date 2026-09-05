'use client'

import { Trash2 } from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { instantToZonedInput, zonedInputToInstant } from '@/lib/dates'
import { SHARE_ZONES } from '../../share'
import type { EditorNode, NodePatch, TextNode } from '../types'

const NODE_LABEL: Record<EditorNode['type'], string> = {
  text: 'Texto',
  photo: 'Foto',
  logo: 'Logo',
  'quote-card': 'Tarjeta',
  shape: 'Forma',
}

/** Atajos de color rápido para texto/forma, además del `ColorPicker` de siempre. */
const QUICK_SWATCHES = ['#ffffff', '#f79009', '#465fff', '#12b76a', '#0d1117']

/** Edita el nodo seleccionado. Sin selección no pinta nada. */
export function InspectorPanel({
  node,
  onChange,
  onRemove,
  onAuctionChange,
  yardTz,
  quoteAuctionEndAt,
}: {
  node: EditorNode | null
  onChange: (patch: NodePatch) => void
  onRemove: () => void
  /** Regenera el texto de subasta con la zona/fecha nuevas. */
  onAuctionChange: (zone: string, endAtOverride: string | null) => void
  yardTz: string
  /** Fecha de la cotización, que es lo que se muestra si no hay override. */
  quoteAuctionEndAt: string | null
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

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="X"
          value={Math.round(node.x)}
          min={-100000}
          max={100000}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label="Y"
          value={Math.round(node.y)}
          min={-100000}
          max={100000}
          onChange={(y) => onChange({ y })}
        />
        <NumberField
          label="Ancho"
          value={Math.round(node.width)}
          min={1}
          max={100000}
          onChange={(width) => onChange({ width })}
        />
        {'height' in node && (
          <NumberField
            label="Alto"
            value={Math.round(node.height)}
            min={1}
            max={100000}
            onChange={(height) => onChange({ height })}
          />
        )}
      </div>

      {node.type === 'text' && node.auction && (
        <AuctionFields
          node={node}
          yardTz={yardTz}
          quoteAuctionEndAt={quoteAuctionEndAt}
          onAuctionChange={onAuctionChange}
        />
      )}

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
            <ColorSwatches
              value={node.fill}
              onChange={(fill) => onChange({ fill })}
            />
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
          {node.gradient ? (
            // Con degradado el color plano no se ve, así que se editan los dos
            // extremos en su lugar — es lo que hace tuneable un "efecto".
            <div className="space-y-2">
              <div>
                <span className="label">Degradado · inicio</span>
                <ColorPicker
                  size="sm"
                  value={node.gradient.from}
                  onChange={(from) =>
                    onChange({
                      gradient: { ...node.gradient!, from },
                    })
                  }
                />
              </div>
              <div>
                <span className="label">Degradado · fin</span>
                <ColorPicker
                  size="sm"
                  value={node.gradient.to}
                  onChange={(to) =>
                    onChange({ gradient: { ...node.gradient!, to } })
                  }
                />
              </div>
            </div>
          ) : (
            <div>
              <span className="label">Color</span>
              <ColorSwatches
                value={node.fill}
                onChange={(fill) => onChange({ fill })}
              />
              <ColorPicker
                size="sm"
                value={node.fill}
                onChange={(fill) => onChange({ fill })}
              />
            </div>
          )}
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

/**
 * Controles de un texto atado a la fecha de subasta.
 *
 * La zona horaria y la fecha se guardan en el nodo, pero lo que se pinta es el
 * `text` ya resuelto: cambiar aquí cualquiera de las dos lo regenera.
 */
function AuctionFields({
  node,
  yardTz,
  quoteAuctionEndAt,
  onAuctionChange,
}: {
  node: TextNode
  yardTz: string
  quoteAuctionEndAt: string | null
  onAuctionChange: (zone: string, endAtOverride: string | null) => void
}) {
  const auction = node.auction
  if (!auction) {
    return null
  }

  // Sin override se muestra la fecha real de la cotización, no un campo vacío.
  const instant = auction.endAtOverride ?? quoteAuctionEndAt

  return (
    <div className="space-y-3 rounded-md border border-(--color-line) bg-(--color-surface-2) p-2.5">
      <p className="text-xs text-(--color-ink-faint)">
        Este texto se genera desde la fecha de subasta.
      </p>

      <div>
        <span className="label">Zona horaria</span>
        <div className="flex flex-wrap gap-1">
          {SHARE_ZONES.map((zone) => (
            <button
              key={zone.key}
              type="button"
              onClick={() => onAuctionChange(zone.key, auction.endAtOverride)}
              className={`rounded px-2 py-1 text-xs transition-colors ${
                auction.zone === zone.key
                  ? 'bg-(--color-copper-soft) text-(--color-copper-dark)'
                  : 'bg-(--color-surface-3) text-(--color-ink-faint) hover:text-(--color-ink)'
              }`}
            >
              {zone.short}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Fecha y hora (hora del yard)</span>
        {/*
          El picker trabaja con componentes de fecha locales y no sabe de zonas:
          se convierte el instante UTC a hora de pared del yard al entrar y de
          vuelta al salir. Se usa el yard en AMBOS sentidos para que el ida y
          vuelta no desplace la hora; la zona de arriba solo cambia cómo se
          MUESTRA en el lienzo.
        */}
        <DateTimePicker
          value={instant ? instantToZonedInput(instant, yardTz) : null}
          onChange={(date) =>
            onAuctionChange(
              auction.zone,
              date ? zonedInputToInstant(date, yardTz).toISOString() : null,
            )
          }
        />
      </div>
    </div>
  )
}

/** Atajos de un clic sobre los 5 colores más usados, sin reemplazar el `ColorPicker` de abajo. */
function ColorSwatches({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  return (
    <div className="mb-1.5 flex gap-1.5">
      {QUICK_SWATCHES.map((color) => (
        <button
          key={color}
          type="button"
          title={color}
          onClick={() => onChange(color)}
          className={`size-6 rounded-md border ${
            value.toLowerCase() === color
              ? 'border-(--color-copper) ring-2 ring-(--color-copper)'
              : 'border-(--color-line-strong)'
          }`}
          style={{ backgroundColor: color }}
        />
      ))}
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
