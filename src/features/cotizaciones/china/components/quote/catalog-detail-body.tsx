'use client'

import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { fetchCatalogVehicleImageUrls } from '@/features/cotizaciones/china/queries/catalog-vehicle-images.client'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

/**
 * Detalle de solo lectura de un ítem del catálogo, para el maestro-detalle del
 * cotizador (drawer desktop / in-place mobile). Galería + campos clave.
 *
 * `features/catalogo` (la ruta `/vehiculos`, fuera de una cotización) tiene su
 * propio `ChinaQuickDrawer` — no reutiliza este componente — porque ahí el
 * detalle necesita el esqueleto completo de un quick-drawer (tabs, footer con
 * "Cotizar", tag de origen), no solo el cuerpo.
 */
export function CatalogDetailBody({
  vehicle: v,
}: {
  vehicle: CatalogVehicleCard
}) {
  const [images, setImages] = useState<string[]>(
    v.images[0]?.url ? [v.images[0].url] : [],
  )
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    fetchCatalogVehicleImageUrls(v.id).then((urls) => {
      if (active && urls.length > 0) {
        setImages(urls)
      }
    })
    return () => {
      active = false
    }
  }, [v.id])

  const rows: [string, string][] = [
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.condition
      ? [
          ['Condición', CONDITION_LABEL[v.condition] ?? v.condition] as [
            string,
            string,
          ],
        ]
      : []),
    ...(v.fuel_type ? [['Combustible', v.fuel_type] as [string, string]] : []),
    ...(v.dimensions
      ? [['Dimensiones', v.dimensions] as [string, string]]
      : []),
    ...(v.qty_per_40hq != null
      ? [['Uds. por 40HQ', String(v.qty_per_40hq)] as [string, string]]
      : []),
  ]

  return (
    <div className="space-y-4">
      {images.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {images.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setPhotoIndex(i)}
              className="aspect-video overflow-hidden rounded-lg border border-(--color-line)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
          <ImageOff size={18} /> <span className="text-xs">Sin imágenes</span>
        </div>
      )}

      <div>
        <h3 className="text-base font-semibold">{v.description}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {v.purchase_price_china != null && (
            <span className="text-lg font-semibold text-(--color-copper)">
              {fmtUsd(v.purchase_price_china)}
            </span>
          )}
          {v.fob_usd != null && (
            <span className="text-sm text-(--color-ink-soft)">
              FOB {fmtUsd(v.fob_usd)}
            </span>
          )}
        </div>
      </div>

      {rows.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {rows.map(([k, val]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-(--color-ink-faint)">{k}</dt>
              <dd className="truncate font-medium">{val}</dd>
            </div>
          ))}
        </dl>
      )}

      {v.note && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          {v.note}
        </p>
      )}

      {photoIndex != null && (
        <PhotoSwipeViewer
          images={images}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </div>
  )
}
