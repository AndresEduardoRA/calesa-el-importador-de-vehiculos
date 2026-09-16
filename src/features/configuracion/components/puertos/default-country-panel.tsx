'use client'

import { useState } from 'react'
import { Star } from 'lucide-react'

interface DefaultCountryPanelProps {
  activeCountry: string
  globalDefaultCountry: string | null
  personalDefaultCountry: string | null
  canSetGlobalDefault: boolean
  onSetGlobal: (country: string) => void
  onSetPersonal: (country: string | null) => void
}

/**
 * Qué país se abre primero, en dos capas (§1/§2.c del plan): el global lo
 * fija quien administra para todo el equipo, la personal la fija cada quien
 * para sí y pisa a la global. Nada silencioso: si la activa es la personal,
 * el botón lo dice ("· solo para vos") — si no, la pantalla abre distinto
 * para cada persona del equipo y nadie entiende por qué.
 */
export function DefaultCountryPanel({
  activeCountry,
  globalDefaultCountry,
  personalDefaultCountry,
  canSetGlobalDefault,
  onSetGlobal,
  onSetPersonal,
}: DefaultCountryPanelProps) {
  const [open, setOpen] = useState(false)

  const effective = personalDefaultCountry ?? globalDefaultCountry
  const label = effective
    ? `Predeterminado: ${effective}${personalDefaultCountry ? ' · solo para vos' : ''}`
    : 'País predeterminado'

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
        aria-expanded={open}
      >
        <Star size={13} />
        {label}
      </button>

      {open && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-(--color-copper)/30 bg-(--color-copper-soft) px-4 py-3">
          <Star size={15} className="shrink-0 text-(--color-copper-dark)" />
          <p className="min-w-60 flex-1 text-sm text-(--color-ink-soft)">
            Qué país se abre primero. El{' '}
            <strong className="text-(--color-ink)">global</strong> lo fija el
            dueño para todo el equipo; cada persona puede pisarlo{' '}
            <strong className="text-(--color-ink)">solo para ella</strong>.
          </p>
          {canSetGlobalDefault && (
            <button
              type="button"
              onClick={() => onSetGlobal(activeCountry)}
              className="btn btn-sm min-h-11 md:min-h-0"
            >
              Fijar global: {activeCountry}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSetPersonal(activeCountry)}
            className="btn btn-sm min-h-11 md:min-h-0"
          >
            Solo para mí: {activeCountry}
          </button>
          {personalDefaultCountry && (
            <button
              type="button"
              onClick={() => onSetPersonal(null)}
              className="btn btn-ghost btn-sm min-h-11 md:min-h-0 text-xs"
            >
              Quitar mi preferencia
            </button>
          )}
        </div>
      )}
    </div>
  )
}
