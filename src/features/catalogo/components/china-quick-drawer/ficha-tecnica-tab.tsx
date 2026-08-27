'use client'

import { useCallback, useEffect, useState } from 'react'
import { FileText, Loader2, Trash2, Upload } from 'lucide-react'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { useCatalogVehicleFiles } from '@/features/catalogo/hooks/use-catalog-vehicle-files'
import {
  fetchCatalogVehicleFiles,
  type CatalogVehicleFileWithUrl,
} from '@/features/catalogo/queries/catalog-vehicle-files.client'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

function isImage(mimeType: string): boolean {
  return mimeType.startsWith('image/')
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Solo se monta cuando la tab está activa (`DetailTabs` renderiza un tab a la
 * vez), así que el fetch es naturalmente perezoso — igual que `FotosTab`.
 */
export function FichaTecnicaTab({
  vehicle,
  canManage,
}: {
  vehicle: CatalogVehicleCard
  canManage?: boolean | undefined
}) {
  const [files, setFiles] = useState<CatalogVehicleFileWithUrl[]>([])
  const [loading, setLoading] = useState(true)
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)

  const refetch = useCallback(async () => {
    const rows = await fetchCatalogVehicleFiles(vehicle.id)
    setFiles(rows)
    setLoading(false)
  }, [vehicle.id])

  useEffect(() => {
    let active = true
    fetchCatalogVehicleFiles(vehicle.id).then((rows) => {
      if (active) {
        setFiles(rows)
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [vehicle.id])

  const { fileRef, uploading, deletingId, handleUpload, handleDelete, dialog } =
    useCatalogVehicleFiles(vehicle.id, () => void refetch())

  const images = files.filter((f) => isImage(f.mimeType))

  return (
    <div className="space-y-4">
      {dialog}

      {loading ? (
        <p className="py-6 text-center text-sm text-(--color-ink-faint)">
          Cargando…
        </p>
      ) : files.length === 0 ? (
        <p className="py-6 text-center text-sm italic text-(--color-ink-faint)">
          Este vehículo no tiene ficha técnica.
        </p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <FileText
                  size={12}
                  className="shrink-0 text-(--color-ink-faint)"
                />
                {isImage(f.mimeType) ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoIndex(images.findIndex((i) => i.id === f.id))
                    }
                    className="truncate text-left text-(--color-copper) hover:underline"
                  >
                    {f.filename}
                  </button>
                ) : f.signedUrl ? (
                  <a
                    href={f.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate text-(--color-copper) hover:underline"
                  >
                    {f.filename}
                  </a>
                ) : (
                  <span className="truncate">{f.filename}</span>
                )}
                <span className="shrink-0 text-xs text-(--color-ink-faint)">
                  ({formatSize(f.sizeBytes)})
                </span>
              </span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => void handleDelete(f.id, f.storagePath)}
                  disabled={deletingId === f.id}
                  className="btn btn-icon btn-icon-danger shrink-0"
                  title="Eliminar"
                >
                  {deletingId === f.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {photoIndex !== null && (
        <PhotoSwipeViewer
          images={images
            .map((i) => i.signedUrl)
            .filter((u): u is string => u != null)}
          index={photoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}

      {canManage && (
        <div className="border-t border-(--color-line) pt-3">
          <label
            className={`
              group flex min-w-0 cursor-pointer items-center gap-3
              rounded-lg border border-dashed px-3 py-2
              transition-colors
              ${
                uploading
                  ? 'cursor-wait border-(--color-line) bg-(--color-surface-2)'
                  : 'border-(--color-line) hover:border-(--color-copper) hover:bg-(--color-surface-2)'
              }
            `}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-(--color-surface-2)">
              {uploading ? (
                <Loader2
                  size={15}
                  className="animate-spin text-(--color-copper)"
                />
              ) : (
                <Upload
                  size={15}
                  className="text-(--color-ink-faint) transition-colors group-hover:text-(--color-copper)"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {uploading ? 'Subiendo archivo…' : 'Adjuntar ficha técnica'}
              </p>
              <p className="truncate text-xs text-(--color-ink-faint)">
                PDF, JPG, PNG, WEBP o HEIC — hasta 20MB
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) {
                  void handleUpload(file)
                }
              }}
              disabled={uploading}
              className="sr-only"
            />
          </label>
        </div>
      )}
    </div>
  )
}
