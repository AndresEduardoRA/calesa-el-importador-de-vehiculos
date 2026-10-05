/**
 * ¿Puede quien mira abrir la ficha logística de este vehículo? Pregunta a
 * `/api/logistica/vehicle-access` (ver su cabecera: la clave de la sección es la efectiva y no se
 * resuelve desde el navegador). Cualquier falla es `false`: sin enlace, nunca un enlace roto.
 */
export async function fetchCanOpenVehicleLogistics(
  vehicleId: string,
): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/logistica/vehicle-access?id=${encodeURIComponent(vehicleId)}`,
      { cache: 'no-store' },
    )
    if (!res.ok) {
      return false
    }
    const body: { canOpen?: unknown } = await res.json()
    return body.canOpen === true
  } catch {
    return false
  }
}
