'use client'

import { useState } from 'react'
import { Images } from 'lucide-react'
import type { Vehicle } from '@/types/database'
import { VehicleImageGallery } from '@/features/vehiculos/components/vehicle-image-gallery'
import { VehicleImagesModal } from '@/features/vehiculos/components/VehicleImagesModal'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'

/** Tab "Fotos" del detalle: galería + modal para elegir la imagen principal. */
export function VehiclePhotosTab({ vehicle }: { vehicle: Vehicle }) {
  const [managing, setManaging] = useState(false)
  const images = vehicleImageUrls(vehicle)

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setManaging(true)}
        className="btn btn-copper btn-sm"
      >
        <Images size={14} /> Cambiar fotos
      </button>

      <VehicleImageGallery
        images={images}
        alt={vehicle.name}
        containerClassName="aspect-video w-full"
      />

      <VehicleImagesModal
        open={managing}
        onClose={() => setManaging(false)}
        vehicle={vehicle}
      />
    </div>
  )
}
