import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { canOpenVehicleLogistics } from '@/features/logistica/queries/vehicle-link-access'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * GET /api/logistica/vehicle-access?id=<uuid>
 *
 * ¿Puede quien mira abrir `/logistica/vehiculo/[id]`? Lo necesita el drawer de una cotización, que
 * se monta en media docena de pantallas y no recibe las claves de quien mira: en vez de pasárselas
 * por cada montaje, pregunta acá. **Por qué una ruta y no un fetch directo a PostgREST**: la clave
 * de la sección es la EFECTIVA (con la perspectiva) y el lint prohíbe resolver permisos desde el
 * navegador (`getEffectivePermissions()` es la única puerta).
 *
 * No filtra nada que quien llama no sepa: devuelve un booleano, y un vehículo inexistente o ajeno
 * da el mismo `false`.
 *
 *   Response: { canOpen: boolean }  |  { error: string }
 */
export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }
  const id = req.nextUrl.searchParams.get('id')
  if (!id || !UUID.test(id)) {
    return NextResponse.json({ error: 'Falta el vehículo.' }, { status: 400 })
  }
  return NextResponse.json({ canOpen: await canOpenVehicleLogistics(id) })
}
