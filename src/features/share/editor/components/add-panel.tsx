'use client'

import {
  CalendarClock,
  Circle,
  FileText,
  Image as ImageIcon,
  Square,
  Type,
} from 'lucide-react'
import { EFFECT_PRESETS } from '../lib/assets'
import type { EditorQuote } from '../types'

/** Qué se puede añadir al lienzo. `photo` viene con la URL elegida. */
export type AddRequest =
  | { kind: 'text' }
  | { kind: 'auction' }
  | { kind: 'logo' }
  | { kind: 'quote-card' }
  | { kind: 'shape'; shape: 'rect' | 'ellipse' }
  | { kind: 'photo'; src: string }

export function AddPanel({
  quote,
  onAdd,
  onEffect,
}: {
  quote: EditorQuote
  onAdd: (request: AddRequest) => void
  onEffect: (key: string) => void
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="label mb-2">Añadir</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onAdd({ kind: 'text' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <Type size={15} /> Texto
          </button>
          <button
            type="button"
            onClick={() => onAdd({ kind: 'auction' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <CalendarClock size={15} /> Subasta
          </button>
          <button
            type="button"
            onClick={() => onAdd({ kind: 'logo' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <ImageIcon size={15} /> Logo
          </button>
          <button
            type="button"
            onClick={() => onAdd({ kind: 'quote-card' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <FileText size={15} /> Tarjeta
          </button>
          <button
            type="button"
            onClick={() => onAdd({ kind: 'shape', shape: 'rect' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <Square size={15} /> Rectángulo
          </button>
          <button
            type="button"
            onClick={() => onAdd({ kind: 'shape', shape: 'ellipse' })}
            className="btn btn-secondary btn-sm justify-start gap-2"
          >
            <Circle size={15} /> Elipse
          </button>
        </div>
      </div>

      <div>
        <p className="label mb-2">
          Fotos del vehículo{' '}
          <span className="text-(--color-ink-faint)">
            ({quote.photos.length})
          </span>
        </p>
        {quote.photos.length === 0 ? (
          <p className="text-xs text-(--color-ink-faint)">
            Esta cotización no tiene fotos.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {quote.photos.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => onAdd({ kind: 'photo', src })}
                title={`Añadir foto ${i + 1}`}
                className="aspect-square overflow-hidden rounded border border-(--color-line) transition-colors hover:border-(--color-copper)"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`Foto ${i + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="label mb-2">Efectos</p>
        <div className="grid grid-cols-2 gap-1.5">
          {EFFECT_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => onEffect(preset.key)}
              className="btn btn-secondary btn-sm justify-start text-xs"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-(--color-ink-faint)">
          Se añaden como una capa más: puedes moverlos, bajarles la opacidad o
          mandarlos al fondo.
        </p>
      </div>
    </div>
  )
}
