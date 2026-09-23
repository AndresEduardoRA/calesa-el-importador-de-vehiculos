'use client'

import { Pentagon } from 'lucide-react'

export function MapLegend() {
  return (
    <div className="rounded-xl border border-(--color-line) p-3 space-y-2 text-xs text-(--color-ink-soft)">
      <p className="font-semibold text-(--color-ink)">Cómo leer el mapa</p>
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full border-2 border-white shadow"
          style={{ background: '#3b82f6' }}
        />
        Puerto disponible — su color es el que elegiste
      </div>
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full border-2 border-white shadow opacity-65"
          style={{ background: 'var(--map-port-off)' }}
        />
        Deshabilitado — no se puede elegir en una operación
      </div>
      <div className="flex items-center gap-2">
        <Pentagon size={12} />
        Área definida (polígono)
      </div>
      <div className="flex items-center gap-2">
        <span
          className="h-2 w-2 rounded-full"
          style={{
            border: '1px solid var(--map-city)',
            background: 'var(--color-surface)',
          }}
        />
        Ciudad de referencia, no es un puerto
      </div>
      <p className="border-t border-(--color-line) pt-2 text-(--color-ink-faint)">
        Los tonos de fondo separan estados y provincias. No significan nada más.
      </p>
    </div>
  )
}
