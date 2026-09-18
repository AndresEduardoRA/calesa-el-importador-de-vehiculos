'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { Card } from '@/components/ui/ui'
import {
  slugify,
  uniqueSlug,
} from '@/features/cotizaciones/lib/card-templates/ids'
import { normalizeHexColor } from './card-template-field-controls'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

const FONT_WEIGHTS = [400, 700, 800, 900] as const
const ALIGNS = ['left', 'center', 'right'] as const

/**
 * Colores (`palette`) y estilos con nombre (`styles`) — el único lugar de la
 * definición donde puede haber un hex literal (docs/plantillas-cotizacion.md
 * §3.2). Borrar un token/estilo en uso no se bloquea acá: lo atrapa
 * `validateCardDefinition` ("color/style desconocido"), visible en el panel
 * de validación del editor — mismo criterio que el resto de las mutaciones
 * de este editor (ver `lib/card-templates/columns.ts`).
 */
export function CardTemplatePalettePanel({
  definition,
  onChange,
}: {
  definition: QuoteCardDefinition
  onChange: (next: QuoteCardDefinition) => void
}) {
  const [newColorLabel, setNewColorLabel] = useState('')

  function addColor() {
    const label = newColorLabel.trim()
    if (!label) {
      return
    }
    const id = uniqueSlug(label, new Set(Object.keys(definition.palette)))
    onChange({
      ...definition,
      palette: { ...definition.palette, [id]: '#cccccc' },
    })
    setNewColorLabel('')
  }

  function setColor(token: string, hex: string) {
    onChange({
      ...definition,
      palette: { ...definition.palette, [token]: normalizeHexColor(hex) },
    })
  }

  function removeColor(token: string) {
    const palette = { ...definition.palette }
    delete palette[token]
    onChange({ ...definition, palette })
  }

  function updateStyle(
    id: string,
    patch: Partial<QuoteCardDefinition['styles'][string]>,
  ) {
    onChange({
      ...definition,
      styles: {
        ...definition.styles,
        [id]: { ...definition.styles[id]!, ...patch },
      },
    })
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Paleta de colores</h3>
        <p className="text-xs text-(--color-ink-faint)">
          Cada color de la tarjeta sale de acá — nunca se escribe un hex suelto
          en una celda. El selector siempre entrega 6 dígitos.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(definition.palette).map(([token, hex]) => (
            <div
              key={token}
              className="flex items-center gap-2 rounded-md border border-(--color-line) p-2"
            >
              <ColorPicker
                value={hex}
                onChange={(c) => setColor(token, c)}
                size="sm"
                colors={[]}
              />
              <span className="flex-1 truncate font-mono text-xs">{token}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm text-(--color-rust)"
                onClick={() => removeColor(token)}
                title={`Quitar ${token}`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            className="input flex-1"
            placeholder="Nombre del color nuevo (ej: azul institucional)"
            value={newColorLabel}
            onChange={(e) => setNewColorLabel(e.target.value)}
          />
          <span className="text-xs text-(--color-ink-faint)">
            id: {slugify(newColorLabel || '…')}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={addColor}
            disabled={!newColorLabel.trim()}
          >
            <Plus size={13} /> Agregar color
          </button>
        </div>
        <div className="flex items-center gap-2 border-t border-(--color-line) pt-3">
          <span className="text-xs text-(--color-ink-soft)">
            Color de las líneas de la planilla
          </span>
          <select
            className="select"
            value={definition.grid}
            onChange={(e) => onChange({ ...definition, grid: e.target.value })}
          >
            {Object.keys(definition.palette).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Estilos</h3>
        <p className="text-xs text-(--color-ink-faint)">
          Tipografía y color de fondo/texto por rol. Cada celda de la tarjeta
          usa uno de estos estilos.
        </p>
        <div className="space-y-2">
          {Object.entries(definition.styles).map(([id, style]) => (
            <div
              key={id}
              className="grid grid-cols-2 gap-2 rounded-md border border-(--color-line) p-2.5 sm:grid-cols-6 sm:items-center"
            >
              <span className="col-span-2 truncate font-mono text-xs sm:col-span-1">
                {id}
              </span>
              <label className="flex items-center gap-1.5 text-xs">
                Fondo
                <select
                  className="select"
                  value={style.bg}
                  onChange={(e) => updateStyle(id, { bg: e.target.value })}
                >
                  {Object.keys(definition.palette).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                Texto
                <select
                  className="select"
                  value={style.fg}
                  onChange={(e) => updateStyle(id, { fg: e.target.value })}
                >
                  {Object.keys(definition.palette).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                Tamaño
                <input
                  type="number"
                  className="input w-16"
                  min={10}
                  max={28}
                  value={style.fontSize}
                  onChange={(e) =>
                    updateStyle(id, { fontSize: Number(e.target.value) })
                  }
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                Peso
                <select
                  className="select"
                  value={style.fontWeight}
                  onChange={(e) =>
                    updateStyle(id, {
                      fontWeight: Number(
                        e.target.value,
                      ) as (typeof FONT_WEIGHTS)[number],
                    })
                  }
                >
                  {FONT_WEIGHTS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                Alineación
                <select
                  className="select"
                  value={style.align}
                  onChange={(e) =>
                    updateStyle(id, {
                      align: e.target.value as (typeof ALIGNS)[number],
                    })
                  }
                >
                  {ALIGNS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
