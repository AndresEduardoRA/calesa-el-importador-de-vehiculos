'use client'

import { Copy } from 'lucide-react'

export function ImagePhotosTab({
  vehicleImages,
  copyImageUrl,
  copyingImages,
  loading = false,
}: {
  /** Las fotos de un vehículo de catálogo se piden al abrir: aún no llegaron. */
  loading?: boolean
  vehicleImages: string[]
  copyImageUrl: (url: string) => void
  copyingImages: boolean
}) {
  if (loading && vehicleImages.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-(--color-ink-faint)">
        Cargando fotos…
      </p>
    )
  }

  if (vehicleImages.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-(--color-ink-faint)">
        Este vehículo no tiene fotos cargadas.
      </p>
    )
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {vehicleImages.map((url, i) => (
          <div
            key={url}
            className="group relative overflow-hidden rounded-lg border border-(--color-line)"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={`Foto ${i + 1}`}
              className="aspect-video w-full object-cover"
            />
            <button
              type="button"
              onClick={() => copyImageUrl(url)}
              disabled={copyingImages}
              title="Copiar imagen"
              className="btn btn-primary btn-sm absolute right-1.5 bottom-1.5 opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-50"
            >
              <Copy size={12} /> Copiar
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
