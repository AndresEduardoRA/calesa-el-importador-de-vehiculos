import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { projectKindOf, resolveVehicleDisplay } from '../lib/vehicle-display'
import { vehicleHeader } from '../quote/lib/quote-vehicle'
import type { QuoteProjectContext } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * El proyecto de una cotización con el encabezado de la planilla (vehículo: año, marca,
 * modelo, versión; VIN; cliente). El vehículo se lee por la RLS de quien mira y sin los de
 * la papelera: uno que no vuelve se muestra con la foto del proyecto, sin año ni marca.
 * `null` si el proyecto no existe o no se ve.
 */
export async function getQuoteProjectContext(
  projectId: string,
): Promise<QuoteProjectContext | null> {
  if (!UUID_RE.test(projectId)) {
    return null
  }
  const supabase = await createClient()
  const { data: project, error } = await supabase
    .from('part_projects')
    .select(
      'id, kind, vehicle_id, china_unit_id, vehicle_label, vin, client_name, closed_at',
    )
    .eq('id', projectId)
    .maybeSingle()
  if (error) {
    throw new Error(`No se pudo leer el proyecto: ${error.message}`)
  }
  if (!project) {
    return null
  }

  const live = project.vehicle_id
    ? (
        await supabase
          .from('vehicles')
          .select('id, name, lot, vin, year, brand, model')
          .eq('id', project.vehicle_id)
          .is('deleted_at', null)
          .maybeSingle()
      ).data
    : null

  const kind = projectKindOf(project.kind)
  const vehicle = resolveVehicleDisplay(
    {
      kind,
      vehicleId: project.vehicle_id,
      chinaUnitId: project.china_unit_id,
      vehicleLabel: project.vehicle_label,
      vin: project.vin,
    },
    live ? { name: live.name, lot: live.lot, vin: live.vin } : null,
  )

  return {
    id: project.id,
    kind,
    closed: project.closed_at != null,
    vehicle,
    header: live
      ? vehicleHeader({
          year: live.year,
          brand: live.brand,
          model: live.model,
          name: live.name,
        })
      : { year: null, brand: null, model: null, version: null },
    clientName: project.client_name,
  }
}
