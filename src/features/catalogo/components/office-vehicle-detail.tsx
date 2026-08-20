'use client'

import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { fmtUsd } from '@/lib/utils'
import { fetchOfficeVehicleImageUrls } from '@/features/catalogo/queries/office-vehicle-images.client'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

const TRANSMISSION_LABEL: Record<string, string> = {
  automatic: 'Automática',
  manual: 'Manual',
  cvt: 'CVT',
  other: 'Otra',
}

const FUEL_LABEL: Record<string, string> = {
  gasoline: 'Gasolina',
  diesel: 'Diésel',
  hybrid: 'Híbrido',
  plugin_hybrid: 'Híbrido enchufable',
  electric: 'Eléctrico',
  other: 'Otro',
}

function customFieldRows(cf: unknown): [string, string][] {
  if (!cf || typeof cf !== 'object' || Array.isArray(cf)) {
    return []
  }
  return Object.entries(cf as Record<string, unknown>).map(([k, v]) => [
    k,
    String(v ?? ''),
  ])
}

/**
 * Ficha de solo lectura del vehículo de oficina: galería + campos.
 *
 * Solo recibe un `OfficeVehicleCard`, cuyo tipo NO incluye `note` ni
 * `min_price_usd` — los campos internos no pueden filtrarse acá ni por
 * descuido, porque no compilarían.
 */
export function OfficeVehicleDetail({
  vehicle: v,
  open,
  onClose,
}: {
  vehicle: OfficeVehicleCard
  open: boolean
  onClose: () => void
}) {
  const [images, setImages] = useState<string[]>(
    v.images[0]?.url ? [v.images[0].url] : [],
  )
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)

  // La card solo trae la portada; el resto se pide al abrir la ficha.
  useEffect(() => {
    if (!open) {
      return
    }
    let active = true
    fetchOfficeVehicleImageUrls(v.id).then((urls) => {
      if (active && urls.length > 0) {
        setImages(urls)
      }
    })
    return () => {
      active = false
    }
  }, [open, v.id])

  const rows: [string, string][] = [
    ...(v.brand ? ([['Marca', v.brand]] as [string, string][]) : []),
    ...(v.model ? ([['Modelo', v.model]] as [string, string][]) : []),
    ...(v.year != null
      ? ([['Año', String(v.year)]] as [string, string][])
      : []),
    ...(v.color ? ([['Color', v.color]] as [string, string][]) : []),
    ...(v.condition
      ? ([['Condición', CONDITION_LABEL[v.condition] ?? v.condition]] as [
          string,
          string,
        ][])
      : []),
    ...(v.mileage_km != null
      ? ([['Kilometraje', `${v.mileage_km.toLocaleString('es-BO')} km`]] as [
          string,
          string,
        ][])
      : []),
    ...(v.transmission
      ? ([
          ['Transmisión', TRANSMISSION_LABEL[v.transmission] ?? v.transmission],
        ] as [string, string][])
      : []),
    ...(v.fuel_type
      ? ([['Combustible', FUEL_LABEL[v.fuel_type] ?? v.fuel_type]] as [
          string,
          string,
        ][])
      : []),
    ...(v.engine_type
      ? ([['Motor', v.engine_type]] as [string, string][])
      : []),
    ...(v.drivetrain
      ? ([['Tracción', v.drivetrain]] as [string, string][])
      : []),
    ...(v.body_style
      ? ([['Carrocería', v.body_style]] as [string, string][])
      : []),
    ...(v.doors != null
      ? ([['Puertas', String(v.doors)]] as [string, string][])
      : []),
    ...(v.passengers != null
      ? ([['Pasajeros', String(v.passengers)]] as [string, string][])
      : []),
    ...(v.plate ? ([['Placa', v.plate]] as [string, string][]) : []),
    ...(v.vin ? ([['VIN', v.vin]] as [string, string][]) : []),
    ...(v.location ? ([['Ubicación', v.location]] as [string, string][]) : []),
    ...(v.has_plates != null
      ? ([['Placado', v.has_plates ? 'Sí' : 'No']] as [string, string][])
      : []),
    ...customFieldRows(v.custom_fields),
  ]

  return (
    <Modal open={open} onClose={onClose} title={v.title} size="lg">
      <div className="space-y-4">
        {images.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {images.map((url, i) => (
              <button
                key={url}
                type="button"
                onClick={() => setPhotoIndex(i)}
                className="overflow-hidden rounded-lg border border-(--color-line)"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`${v.title} — foto ${i + 1}`}
                  className="aspect-square w-full object-cover transition-transform hover:scale-105"
                />
              </button>
            ))}
          </div>
        ) : (
          <p className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-(--color-line) py-10 text-sm text-(--color-ink-faint)">
            <ImageOff size={18} /> Sin imágenes
          </p>
        )}

        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="tabular text-2xl font-bold text-(--color-copper)">
            {fmtUsd(v.price_usd)}
          </p>
          {v.price_bob != null && (
            <p className="tabular text-sm text-(--color-ink-soft)">
              Bs. {v.price_bob.toLocaleString('es-BO')}
            </p>
          )}
          {v.is_negotiable && (
            <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
              Negociable
            </span>
          )}
          {v.accepts_trade_in && (
            <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
              Acepta permuta
            </span>
          )}
        </div>

        {v.description && (
          <p className="whitespace-pre-line text-sm text-(--color-ink-soft)">
            {v.description}
          </p>
        )}

        {rows.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-(--color-line) pt-4 text-sm sm:grid-cols-3">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-(--color-ink-faint)">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {photoIndex !== null && (
        <PhotoSwipeViewer
          images={images}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </Modal>
  )
}
