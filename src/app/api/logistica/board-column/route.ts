import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { BOARD_COLUMN_LAST_PAGE } from '@/features/logistica/lib/board-pagination'
import { getBoardColumnPage } from '@/features/logistica/queries/operations-board'

export const dynamic = 'force-dynamic'

/**
 * GET /api/logistica/board-column?state=<uuid>&page=<n>&…filtros
 *
 * Una página posterior de UNA columna del tablero de operaciones, para el
 * "Cargar más" (`board-column.client.ts`). Los filtros viajan con los mismos
 * nombres de param que la URL de `/logistica` — misma fuente de verdad
 * (`LOGISTICS_FILTER_PARAMS`), así que la página 2 de una columna sale del
 * mismo universo que la 1.
 *
 * **Por qué existe esta ruta en vez de un fetch directo a PostgREST desde el
 * browser** (que es el patrón normal de los `*.client.ts` de esta feature):
 * el recorte por asesor NO es RLS. La política de `vehicles` es
 * `vehicles: leer todos autenticado` → `USING (deleted_at IS NULL)`, y lo
 * único que limita a un asesor a sus vehículos es el `.or()` de
 * `getAdvisorVehicleScope`, que contiene un `id.in.(…)` sin cota. Mandarlo al
 * cliente sería a la vez filtrar del lado inseguro y reexportar al browser el
 * mismo `in` de cientos de ids que hizo estallar el tablero con `414 URI Too
 * Long` (ver `20260816120000_logistics_vehicles_view.sql`). Resolviéndolo acá,
 * la request del browser lleva un uuid de fase y un número de página, y nada
 * más.
 *
 *   Response: { vehicles, total, blockedReasons }  |  { error: string }
 */
export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }

  const { searchParams } = req.nextUrl
  const stateId = searchParams.get('state')
  if (!stateId) {
    return NextResponse.json({ error: 'Falta la fase.' }, { status: 400 })
  }

  // El techo por columna se hace cumplir acá, no solo escondiendo el botón:
  // la página 0 la sirve el Server Component, y más allá de
  // BOARD_COLUMN_LAST_PAGE el tablero deriva a la lista paginada.
  const page = Number(searchParams.get('page'))
  if (!Number.isInteger(page) || page < 1 || page > BOARD_COLUMN_LAST_PAGE) {
    return NextResponse.json(
      { error: 'Página fuera del tope del tablero.' },
      { status: 400 },
    )
  }

  const filterParams = Object.fromEntries(searchParams)
  const result = await getBoardColumnPage(profile, {
    stateId,
    page,
    searchParams: filterParams,
  })
  if (!result) {
    return NextResponse.json(
      { error: 'Esa fase no es una columna del tablero.' },
      { status: 404 },
    )
  }

  return NextResponse.json(result)
}
