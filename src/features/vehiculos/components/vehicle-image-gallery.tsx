'use client'

import { useState } from 'react'
import { Car } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PhotoSwipeViewer } from '../../../components/ui/photo-swipe-viewer'

interface VehicleImageGalleryProps {
  images: string[]
  alt: string
  containerClassName?: string
  children?: React.ReactNode
}

export function VehicleImageGallery({
  images,
  alt,
  containerClassName,
  children,
}: VehicleImageGalleryProps) {
  const [idx, setIdx] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const src = images[idx] ?? null

  return (
    <div>
      <div
        className={cn(
          'relative overflow-hidden bg-(--color-surface-2)',
          containerClassName,
          src && 'cursor-zoom-in',
        )}
        onClick={() => {
          if (src) {
            setLightboxIndex(idx)
          }
        }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt={alt}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
            <Car size={48} />
          </div>
        )}
        {children}
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto p-2">
          {images.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setIdx(i)
              }}
              aria-label={`Imagen ${i + 1}`}
              className={cn(
                'h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-all',
                i === idx
                  ? 'border-brand-500 opacity-100'
                  : 'border-transparent opacity-50 hover:opacity-90',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {lightboxIndex !== null && (
        <PhotoSwipeViewer
          images={images}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  )
}
