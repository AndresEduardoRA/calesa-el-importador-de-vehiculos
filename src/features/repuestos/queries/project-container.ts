import 'server-only'

import { normalizeContainer } from '../lib/item-container-window'
import type { Supabase } from './item-documents'

/**
 * El contenedor del vehículo (o de la unidad China) al que viajaría un repuesto del proyecto, o
 * `null` si no tiene ninguno o el proyecto no tiene vehículo del sistema (externo, venta suelta).
 * Alimenta el aviso del interruptor «Viaja con el vehículo» (H9, docs/auditoria-coherencia.md): con
 * la marca de la fase apagada, pasarlo a `vehicle` cambia el contenedor que el repuesto ve si el
 * suyo difiere de éste. El rechazo lo decide la base; esto sólo deja decirlo antes de intentar.
 *
 * Lee la MISMA fuente que la vista `part_item_transport` y que `_part_project_container` —la fila
 * de transporte del vehículo o de la unidad—, por la RLS de quien mira: los lectores de repuestos
 * ya la leen (las políticas «leer desde repuestos» de B5 y C6) y la RESTRICTIVE de la papelera
 * esconde la de un vehículo borrado, que es justo lo que la vista trata como «ninguno». Una sola
 * fila por clave primaria, acotada al vínculo del proyecto.
 */
export async function getProjectVehicleContainer(
  supabase: Supabase,
  link: { vehicleId: string | null; chinaUnitId: string | null },
): Promise<string | null> {
  if (link.vehicleId) {
    const { data, error } = await supabase
      .from('vehicle_transport')
      .select('container_number')
      .eq('vehicle_id', link.vehicleId)
      .maybeSingle()
    if (error) {
      throw new Error(
        `No se pudo leer el contenedor del vehículo: ${error.message}`,
      )
    }
    return normalizeContainer(data?.container_number)
  }
  if (link.chinaUnitId) {
    const { data, error } = await supabase
      .from('china_unit_transport')
      .select('container_number')
      .eq('unit_id', link.chinaUnitId)
      .maybeSingle()
    if (error) {
      throw new Error(
        `No se pudo leer el contenedor de la unidad: ${error.message}`,
      )
    }
    return normalizeContainer(data?.container_number)
  }
  return null
}
