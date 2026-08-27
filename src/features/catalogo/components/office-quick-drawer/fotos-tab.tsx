'use client'

import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { fetchOfficeVehicleImageUrls } from '@/features/catalogo/queries/office-vehicle-images.client'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Solo se monta cuando la tab está activa (`DetailTabs` renderiza un tab a la
 * vez), así que el fetch de la galería completa es naturalmente perezoso: no
 * se pide hasta que el usuario entra a esta tab. La card solo trae la
 * portada; el resto se pide acá.
 */
export function FotosTab({ vehicle: v }: { vehicle: OfficeVehicleCard }) {
  const [images, setImages] = useState<string[]>(
    v.images[0]?.url ? [v.images[0].url] : [],
  )
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    fetchOfficeVehicleImageUrls(v.id).then((urls) => {
      if (active && urls.length > 0) {
        setImages(urls)
      }
    })
    return () => {
      active = false
    }
  }, [v.id])

  return (
    <div className="space-y-4">
      {images.length === 0 ? (
        <p className="py-6 text-center text-sm italic text-(--color-ink-faint)">
          Este vehículo no tiene fotos.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setPhotoIndex(i)}
              className="group relative overflow-hidden rounded-lg border border-(--color-line)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`${v.title} — foto ${i + 1}`}
                className="aspect-video w-full object-cover transition-transform group-hover:scale-105"
              />
              {i === 0 && (
                <span className="absolute left-1.5 bottom-1.5 flex items-center gap-0.5 rounded bg-(--color-copper)/90 px-1.5 py-0.5 text-[0.6rem] font-semibold text-white">
                  <Star size={9} fill="currentColor" /> Principal
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {photoIndex !== null && (
        <PhotoSwipeViewer
          images={images}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </div>
  )
}
