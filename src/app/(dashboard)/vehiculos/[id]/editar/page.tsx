import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, BackLink } from '@/components/ui/ui'
import { VehicleForm } from '@/features/vehiculos/components/vehicle-form'
import { updateVehicle } from '@/features/vehiculos/actions/actions'
import { getVehicleForEdit } from '@/features/vehiculos/queries/vehicle-edit'

export const dynamic = 'force-dynamic'

export default async function EditVehiclePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  await requireProfile()

  const vehicle = await getVehicleForEdit(id)
  if (!vehicle) {
    notFound()
  }

  return (
    <>
      <BackLink href={`/vehiculos/${id}`} label="Volver al vehículo" />
      <PageHeader kicker="Inventario" title={`Editar · ${vehicle.name}`} />
      <VehicleForm action={updateVehicle.bind(null, id)} defaults={vehicle} />
    </>
  )
}
