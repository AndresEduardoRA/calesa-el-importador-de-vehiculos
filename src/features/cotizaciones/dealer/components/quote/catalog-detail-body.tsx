'use client'

import { useEffect, useState } from 'react'
import { ImageOff, Loader2 } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { dealerTypeLabel } from '@/features/catalogo/components/dealer-vehicle-card'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'
import { fetchDealerVehicleDetail } from '@/features/catalogo/queries/dealer-vehicles.client'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/**
 * Detalle de sólo lectura de una ficha del catálogo dealer, para el maestro-detalle
 * del drawer de elegir: todas las fotos, el tipo, el precio con su fecha, el dealer,
 * las millas, el VIN y la nota. Lee la ficha **por id** (`fetchDealerVehicleDetail`):
 * la fila de la lista sólo trae la portada.
 *
 * `onLoaded` le entrega la ficha entera al padre, que con ella arma el «Elegir» sin
 * volver a pedirla.
 */
export function DealerCatalogDetailBody({
  vehicleId,
  onLoaded,
}: {
  vehicleId: string
  onLoaded: (detail: DealerVehicleDetail | null) => void
}) {
  const [result, setResult] = useState<
    | { id: string; state: 'ok'; detail: DealerVehicleDetail }
    | { id: string; state: 'missing' | 'error' }
    | null
  >(null)
  const [attempt, setAttempt] = useState(0)
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    fetchDealerVehicleDetail(vehicleId)
      .then((detail) => {
        if (!active) {
          return
        }
        setResult(
          detail
            ? { id: vehicleId, state: 'ok', detail }
            : { id: vehicleId, state: 'missing' },
        )
        onLoaded(detail)
      })
      .catch(() => {
        if (active) {
          setResult({ id: vehicleId, state: 'error' })
          onLoaded(null)
        }
      })
    return () => {
      active = false
    }
  }, [vehicleId, attempt, onLoaded])

  const current = result?.id === vehicleId ? result : null

  if (!current) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
        <Loader2 size={15} className="animate-spin" /> Cargando la ficha…
      </div>
    )
  }
  if (current.state === 'error') {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust-ink)"
      >
        <span>No se pudo cargar la ficha.</span>
        <button
          type="button"
          onClick={() => {
            setResult(null)
            setAttempt((n) => n + 1)
          }}
          className="btn btn-secondary btn-sm"
        >
          Reintentar
        </button>
      </div>
    )
  }
  if (current.state !== 'ok') {
    return (
      <p className="py-10 text-center text-sm text-(--color-ink-faint)">
        Esa ficha ya no está disponible.
      </p>
    )
  }

  const { vehicle: v, images } = current.detail
  const urls = images.map((i) => i.url)
  const rows: [string, string][] = [
    ['Tipo', dealerTypeLabel(v.vehicle_type)],
    ...(v.brand ? [['Marca', v.brand] as [string, string]] : []),
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.trim ? [['Versión', v.trim] as [string, string]] : []),
    ...(v.mileage_mi != null
      ? [['Millas', v.mileage_mi.toLocaleString('es-BO')] as [string, string]]
      : []),
    ...(v.color ? [['Color', v.color] as [string, string]] : []),
    ...(v.vin ? [['VIN', v.vin] as [string, string]] : []),
    ...(v.dealer_name ? [['Dealer', v.dealer_name] as [string, string]] : []),
    ...(v.dealer_location
      ? [['Ubicación', v.dealer_location] as [string, string]]
      : []),
  ]

  return (
    <div className="space-y-4" data-testid="dealer-picker-detail">
      {urls.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setPhotoIndex(i)}
              className="aspect-video overflow-hidden rounded-lg border border-(--color-line)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt=""
                decoding="async"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
          <ImageOff size={18} /> <span className="text-xs">Sin imágenes</span>
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{v.title}</h3>
          {!v.is_active && <span className="badge text-[10px]">Archivada</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {v.dealer_price_usd != null ? (
            <>
              <span className="text-lg font-semibold text-(--color-copper)">
                {fmtUsd(v.dealer_price_usd)}
              </span>
              {v.dealer_price_at && (
                <span className="text-sm text-(--color-ink-soft)">
                  al {fmtDealerPriceDate(v.dealer_price_at)}
                </span>
              )}
            </>
          ) : (
            <span className="text-sm text-(--color-ink-faint)">
              Sin precio sugerido
            </span>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {rows.map(([k, val]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-(--color-ink-faint)">{k}</dt>
            <dd className="truncate font-medium">{val}</dd>
          </div>
        ))}
      </dl>

      {v.note && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          {v.note}
        </p>
      )}

      {photoIndex != null && (
        <PhotoSwipeViewer
          images={urls}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </div>
  )
}
