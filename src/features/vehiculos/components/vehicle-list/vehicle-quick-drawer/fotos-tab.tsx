'use client'

import { Images, Star } from 'lucide-react'
import type { Vehicle } from '@/types/database'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'

export function FotosTab({
  vehicle,
  onManage,
  onOpenPhotos,
}: {
  vehicle: Vehicle
  onManage: () => void
  onOpenPhotos: (images: string[]) => void
}) {
  const images = vehicleImageUrls(vehicle)

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onManage}
        className="btn btn-copper btn-sm w-full justify-center gap-1.5"
      >
        <Images size={13} /> Cambiar fotos
      </button>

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
              onClick={() => onOpenPhotos(images)}
              className="group relative overflow-hidden rounded-lg border border-(--color-line)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`Foto ${i + 1}`}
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
    </div>
  )
}
