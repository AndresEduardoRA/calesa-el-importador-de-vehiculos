'use client'

import { ClipboardPaste, Copy, LayoutTemplate, Square } from 'lucide-react'
import { ART_FORMATS } from '../../constants'
import type { ArtFormat } from '../../types'
import { BACKGROUND_PRESETS, EFFECT_PRESETS } from '../lib/assets'
import type { BackgroundSpec, EditorDoc } from '../types'

/** Ajustes del lienzo entero: formato, fondo, efectos y punto de partida. */
export function DocumentPanel({
  doc,
  onFormat,
  onBackground,
  onEffect,
  onResetTemplate,
  onBlank,
  onCopyDoc,
  onPasteDoc,
}: {
  doc: EditorDoc
  onFormat: (format: ArtFormat) => void
  onBackground: (background: BackgroundSpec) => void
  onEffect: (key: string) => void
  onResetTemplate: () => void
  onBlank: () => void
  /** Vuelca el documento a JSON en el portapapeles. */
  onCopyDoc: () => void
  /** Reconstruye el documento desde un JSON pegado. */
  onPasteDoc: () => void
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="label mb-2">Formato</p>
        <div className="grid grid-cols-2 gap-1.5">
          {ART_FORMATS.map((format) => (
            <button
              key={format.key}
              type="button"
              onClick={() => onFormat(format)}
              className={`rounded-md border px-2 py-1.5 text-xs transition-colors ${
                doc.format === format.key
                  ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)'
                  : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-line-strong)'
              }`}
            >
              {format.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="label mb-2">Fondo</p>
        <div className="grid grid-cols-3 gap-1.5">
          {BACKGROUND_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              title={preset.label}
              onClick={() => onBackground(preset.spec)}
              className="h-8 rounded-md border border-(--color-line) transition-transform hover:scale-105"
              style={{
                background:
                  preset.spec.kind === 'gradient'
                    ? `linear-gradient(${preset.spec.angle}deg, ${preset.spec.from}, ${preset.spec.to})`
                    : preset.spec.color,
              }}
            />
          ))}
        </div>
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

      <div>
        <p className="label mb-2">Empezar de</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onResetTemplate}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <LayoutTemplate size={14} /> Diseño base
          </button>
          <button
            type="button"
            onClick={onBlank}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <Square size={14} /> En blanco
          </button>
        </div>
      </div>

      <div>
        <p className="label mb-2">Diseño como JSON</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onCopyDoc}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <Copy size={14} /> Copiar
          </button>
          <button
            type="button"
            onClick={onPasteDoc}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <ClipboardPaste size={14} /> Pegar
          </button>
        </div>
        <p className="mt-1.5 text-xs text-(--color-ink-faint)">
          El documento entero es JSON: copiarlo y pegarlo reconstruye el lienzo
          idéntico. Es la base de guardar plantillas.
        </p>
      </div>
    </div>
  )
}
