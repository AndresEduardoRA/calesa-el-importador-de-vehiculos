'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, X, GripVertical, Plus, Star } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { Vehicle } from '@/types/database'
import { updateVehicleImages } from '../actions/actions'

function vehicleImageUrls(v: Vehicle): string[] {
  return [
    v.image_url,
    v.image_url_2,
    v.image_url_3,
    v.image_url_4,
    v.image_url_5,
  ].filter((u): u is string => typeof u === 'string' && u.trim() !== '')
}

export function VehicleImagesModal({
  open,
  onClose,
  vehicle,
}: {
  open: boolean
  onClose: () => void
  vehicle: Vehicle
}) {
  const router = useRouter()
  const [images, setImages] = useState<string[]>([])
  const [newUrl, setNewUrl] = useState('')
  const [saving, setSaving] = useState(false)

  // Drag-to-reorder state
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  // Recarga las fotos del vehículo al abrir, ajustado durante el render.
  const [prevResetKey, setPrevResetKey] = useState({ open, vehicle })
  if (open !== prevResetKey.open || vehicle !== prevResetKey.vehicle) {
    setPrevResetKey({ open, vehicle })
    if (open) {
      setImages(vehicleImageUrls(vehicle))
      setNewUrl('')
    }
  }

  function handleDragStart(i: number) {
    setDragIndex(i)
  }

  function handleDragOver(e: React.DragEvent, i: number) {
    e.preventDefault()
    setOverIndex(i)
  }

  function handleDrop(e: React.DragEvent, i: number) {
    e.preventDefault()
    const from = dragIndex
    if (from === null || from === i) {
      setDragIndex(null)
      setOverIndex(null)
      return
    }
    const next = [...images]
    const [item] = next.splice(from, 1)
    if (item === undefined) {
      return
    }
    next.splice(i, 0, item)
    setImages(next)
    setDragIndex(null)
    setOverIndex(null)
  }

  function handleDragEnd() {
    setDragIndex(null)
    setOverIndex(null)
  }

  function removeImage(i: number) {
    setImages((prev) => prev.filter((_, idx) => idx !== i))
  }

  function addImage() {
    const url = newUrl.trim()
    if (!url) {
      return
    }
    if (images.length >= 5) {
      toast.error('Máximo 5 imágenes')
      return
    }
    if (images.includes(url)) {
      toast.error('Esa URL ya está en la lista')
      return
    }
    setImages((prev) => [...prev, url])
    setNewUrl('')
  }

  function setMain(i: number) {
    if (i === 0) {
      return
    }
    const next = [...images]
    const [item] = next.splice(i, 1)
    if (item === undefined) {
      return
    }
    next.unshift(item)
    setImages(next)
  }

  async function handleSave() {
    setSaving(true)
    const result = await updateVehicleImages(vehicle.id, images)
    setSaving(false)
    if (result?.error) {
      toast.error(result.error)
      return
    }
    toast.success('Imágenes actualizadas')
    onClose()
    router.refresh()
  }

  return (
    <Modal open={open} onClose={onClose} title="Gestionar fotos" size="md">
      <div className="space-y-4">
        {images.length === 0 ? (
          <p className="py-4 text-center text-sm text-(--color-ink-faint) italic">
            Este vehículo no tiene fotos. Agrega una URL abajo.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {images.map((url, i) => (
              <div
                key={url}
                draggable
                onDragStart={() => handleDragStart(i)}
                onDragOver={(e) => handleDragOver(e, i)}
                onDrop={(e) => handleDrop(e, i)}
                onDragEnd={handleDragEnd}
                className={`group relative overflow-hidden rounded-lg border transition-all ${
                  overIndex === i && dragIndex !== i
                    ? 'border-(--color-copper) ring-1 ring-(--color-copper)'
                    : 'border-(--color-line)'
                } ${dragIndex === i ? 'opacity-40' : ''}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`Foto ${i + 1}`}
                  className="aspect-video w-full object-cover"
                />

                {/* Drag handle */}
                <div className="absolute left-1.5 top-1.5 cursor-grab rounded bg-black/60 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <GripVertical size={14} />
                </div>

                {/* Main (first) badge */}
                {i === 0 && (
                  <span className="absolute left-1.5 bottom-1.5 flex items-center gap-0.5 rounded bg-(--color-copper)/90 px-1.5 py-0.5 text-[0.6rem] font-semibold text-white">
                    <Star size={9} fill="currentColor" /> Principal
                  </span>
                )}

                {/* Set as main button (for non-first) */}
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() => setMain(i)}
                    title="Establecer como principal"
                    className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[0.6rem] text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    Principal
                  </button>
                )}

                {/* Delete button */}
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  title="Eliminar foto"
                  className="btn absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-0 bg-black/60 p-0 text-white opacity-0 transition-opacity hover:bg-red-600 group-hover:opacity-100"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Add new URL */}
        {images.length < 5 && (
          <div className="flex gap-2">
            <input
              type="url"
              className="input flex-1 text-sm"
              placeholder="https://cs.copart.com/…"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addImage()
                }
              }}
            />
            <button
              type="button"
              onClick={addImage}
              disabled={!newUrl.trim()}
              className="btn btn-ghost btn-sm shrink-0 gap-1"
            >
              <Plus size={14} /> Agregar
            </button>
          </div>
        )}

        <p className="text-xs text-(--color-ink-faint)">
          {images.length}/5 fotos · Arrastrá para reordenar · La primera es la
          principal
        </p>

        {/* Actions */}
        <div className="flex gap-2 border-t border-(--color-line) pt-4">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost flex-1"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn btn-copper flex-1 gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
        </div>
      </div>
    </Modal>
  )
}
