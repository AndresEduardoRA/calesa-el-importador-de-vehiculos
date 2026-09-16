'use client'

import { MousePointerClick, Plus, Target } from 'lucide-react'
import type { NearestQuery } from '@/features/configuracion/components/puertos/political-map'
import type { Port } from '@/types/database'

interface NearestPortCardProps {
  nearestQuery: NearestQuery | null
  activeCountry: string
  onSwitchCountry: (country: string) => void
  onSelectPort: (port: Port) => void
  onCreateHere: (point: { lat: number; lng: number }) => void
}

/**
 * "Tocá un punto del mapa" hasta que haya uno; después, el puerto disponible
 * más cercano en TODA la base (decisión 3 — no acotado al país activo), en
 * línea recta y en km enteros, dicho como tal (nunca tiempo de viaje). Si es
 * de otro país, lo dice explícito y ofrece cambiar de pestaña (§4.c/§4 del
 * prompt). Sin ningún puerto disponible con el que comparar, ofrece "Crear
 * puerto acá" igual — el pin ya tiene el punto.
 */
export function NearestPortCard({
  nearestQuery,
  activeCountry,
  onSwitchCountry,
  onSelectPort,
  onCreateHere,
}: NearestPortCardProps) {
  if (!nearestQuery) {
    return (
      <div className="rounded-xl border border-dashed border-(--color-line-strong) bg-(--color-paper) p-4 text-center">
        <MousePointerClick
          size={20}
          className="mx-auto text-(--color-ink-faint)"
        />
        <p className="mt-2 text-sm font-medium">Tocá un punto del mapa</p>
        <p className="mt-1 text-xs text-(--color-ink-faint)">
          Te digo qué puerto queda más cerca y a cuántos kilómetros.
        </p>
      </div>
    )
  }

  const { point, near } = nearestQuery

  if (!near) {
    return (
      <div className="rounded-xl border border-(--color-copper)/35 bg-(--color-copper-soft) p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Target size={15} className="text-(--color-copper-dark)" />
          <p className="text-xs font-semibold uppercase tracking-wide text-(--color-copper-dark)">
            Puerto más cercano
          </p>
        </div>
        <p className="font-mono text-xs text-(--color-ink-soft)">
          Punto: {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
        </p>
        <p className="text-sm text-(--color-ink-soft)">
          No hay ningún puerto disponible en toda la base con el que comparar.
        </p>
        <button
          type="button"
          onClick={() => onCreateHere(point)}
          className="btn btn-copper btn-sm min-h-11 md:min-h-0 w-full justify-center"
        >
          <Plus size={13} /> Crear puerto acá
        </button>
      </div>
    )
  }

  const { port, distanceKm } = near
  const far = port.country !== activeCountry

  return (
    <div className="rounded-xl border border-(--color-copper)/35 bg-(--color-copper-soft) p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Target size={15} className="text-(--color-copper-dark)" />
        <p className="text-xs font-semibold uppercase tracking-wide text-(--color-copper-dark)">
          Puerto más cercano
        </p>
      </div>
      <p className="font-mono text-xs text-(--color-ink-soft)">
        Punto: {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
      </p>
      <div className="flex items-center gap-3">
        <span
          className="h-3 w-3 shrink-0 rounded-full border-2 border-white shadow"
          style={{ background: port.color }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{port.name}</p>
          <p className="text-xs text-(--color-ink-soft)">
            {[port.code, port.city, port.country].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="font-mono text-lg font-semibold whitespace-nowrap">
          {Math.round(distanceKm).toLocaleString('es-BO')}
          <span className="text-xs font-normal text-(--color-ink-soft)">
            {' '}
            km
          </span>
        </p>
      </div>
      <p className="text-xs text-(--color-ink-faint)">
        En línea recta, no tiempo de viaje.
      </p>
      {far && (
        <p className="text-xs text-(--color-amber-ink)">
          Está en {port.country}, no en el país que estás viendo.
        </p>
      )}
      <div className="flex gap-2 border-t border-(--color-copper)/20 pt-3">
        <button
          type="button"
          onClick={() => {
            if (far && port.country) {
              onSwitchCountry(port.country)
            }
            onSelectPort(port)
          }}
          className="btn btn-sm min-h-11 md:min-h-0 flex-1 justify-center"
        >
          {far ? `Cambiar a ${port.country}` : 'Seleccionar'}
        </button>
        <button
          type="button"
          onClick={() => onCreateHere(point)}
          className="btn btn-copper btn-sm min-h-11 md:min-h-0 flex-1 justify-center"
        >
          <Plus size={13} /> Crear acá
        </button>
      </div>
    </div>
  )
}
