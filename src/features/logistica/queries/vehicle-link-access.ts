import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { createClient } from '@/lib/supabase/server'

/**
 * ¿Quien mira puede abrir `/logistica/vehiculo/[id]` desde un enlace de OTRA pantalla (el drawer de
 * una cotización, hoy)? Las dos mismas condiciones que la página:
 *
 *  - **la sección**, por clave efectiva (`logistics.section.read`, con la perspectiva): es lo que
 *    mira `(logistica)/layout.tsx`, y sin ella la página da 404;
 *  - **el vehículo a su alcance**, que decide la base (`can_access_vehicle_logistics`, con las claves
 *    REALES): es lo que mira la página de la ficha, y fuera del alcance también da 404.
 *
 * Un enlace que no abre es navegación rota, así que cualquiera de las dos que falte ⇒ `false` y la
 * pantalla muestra la fase sin enlace. Desde H11 la sección se abre por clave y no por rol: dueño y
 * admin la tienen por su rol, y un rol adicional (p. ej. «Encargado de logística» sobre un asesor)
 * también, para los vehículos a su alcance.
 *
 * Una lectura que falla es `false`, no un error: de menos (sin enlace), nunca roto.
 */
export async function canOpenVehicleLogistics(
  vehicleId: string,
): Promise<boolean> {
  if (!(await getEffectivePermissions()).has('logistics.section.read')) {
    return false
  }
  const supabase = await createClient()
  const { data } = await supabase.rpc('can_access_vehicle_logistics', {
    p_vehicle_id: vehicleId,
  })
  return data === true
}
