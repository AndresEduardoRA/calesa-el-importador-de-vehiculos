import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getChainScreenData } from '@/features/logistica/queries/chain-page'

export const dynamic = 'force-dynamic'

/** Tope de páginas que sirve el «Cargar 20 más». */
const CHAIN_LAST_PAGE = 50

/**
 * GET /api/logistica/chain?page=<n>&…filtros
 *
 * Una página posterior de La cadena, para el «Cargar 20 más». Los filtros
 * viajan con los mismos nombres de param que la URL de `/logistica/cadena`
 * (`LOGISTICS_FILTER_PARAMS`), así que la página 2 sale del mismo universo y
 * en el mismo orden que la 1 — y ese orden es TOTAL hasta el `id`, que es lo
 * que impide que una fila empatada se duplique o se saltee entre páginas.
 *
 * **Por qué existe esta ruta en vez de un fetch directo a PostgREST**, que es
 * el patrón normal de los `*.client.ts` de esta feature — el mismo motivo por
 * el que existía `/api/logistica/board-column`, que G11 retiró con el tablero:
 * el recorte por asesor no es RLS de
 * `vehicles` —esa policy es `USING (deleted_at IS NULL)`— sino de qué relación
 * se lee (`logistics_vehicles_scoped` vs. `logistics_vehicles`), y esa
 * decisión se toma contra la clave REAL `logistics.read.all` en el servidor. Dejársela al browser
 * sería dejar que el cliente elija su propio alcance. Acá la request lleva un
 * número de página y los filtros activos: su tamaño no depende de cuántos
 * vehículos haya.
 *
 * El gate de la sección (`logistics.section.read`, efectiva) lo hace el layout
 * de `(logistica)` para las páginas, pero un route handler no pasa por ese
 * layout: acá se repite. Sin la clave, 404, como la página. Es hoy el único route handler de la sección que sirve
 * datos: `/api/logistica/file-url` firma un archivo por id.
 *
 *   Response: { groups, total }  |  { error: string }
 */
export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }
  if (!(await getEffectivePermissions()).has('logistics.section.read')) {
    return NextResponse.json({ error: 'No encontrado.' }, { status: 404 })
  }

  const searchParams = Object.fromEntries(req.nextUrl.searchParams)
  const page = Number(searchParams.page)
  if (!Number.isInteger(page) || page < 2 || page > CHAIN_LAST_PAGE) {
    return NextResponse.json(
      { error: 'Página fuera del tope de la cadena.' },
      { status: 400 },
    )
  }

  const data = await getChainScreenData(searchParams, page)
  return NextResponse.json({ groups: data.groups, total: data.total })
}
