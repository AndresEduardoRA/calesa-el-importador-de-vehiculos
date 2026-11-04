'use client'

import { useState } from 'react'
import { Pencil, Star } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/**
 * Las fotos de la ficha, ya leídas por el servidor junto con ella (son 12 como
 * mucho: `DEALER_VEHICLE_MAX_IMAGES`). Dueño y admin gestionan el orden y el alta
 * desde el editor, igual que en China y Oficina: acá un atajo a él.
 */
export function FotosTab({
  detail,
  canManage,
  onEdit,
}: {
  detail: DealerVehicleDetail
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
}) {
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)
  const urls = detail.images.map((i) => i.url)
  const title = detail.vehicle.title

  return (
    <div className="space-y-4">
      {canManage && onEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onEdit}
            className="btn btn-secondary btn-sm gap-1"
          >
            <Pencil size={13} /> Gestionar fotos
          </button>
        </div>
      )}

      {urls.length === 0 ? (
        <p className="py-6 text-center text-sm italic text-(--color-ink-faint)">
          Esta ficha no tiene fotos.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setPhotoIndex(i)}
              className="group relative overflow-hidden rounded-lg border border-(--color-line)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`${title} — foto ${i + 1}`}
                loading="lazy"
                decoding="async"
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
          images={urls}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
    </div>
  )
}
