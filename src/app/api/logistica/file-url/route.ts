import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { getLogisticsFileUrl } from '@/features/logistica/queries/logistics-files'

export const dynamic = 'force-dynamic'

/**
 * GET /api/logistica/file-url?doc=<uuid>
 *
 * URL firmada de UN archivo del explorador (`/logistica/archivos`), pedida al
 * abrir su previsualización. Solo transporte: toda la lectura vive en
 * `queries/logistics-files.ts`, como el resto de la capa de datos.
 *
 * **Por qué esta ruta existe en vez de firmar desde el browser**, que es el
 * patrón normal de los `*.client.ts` de esta feature: firmar en el cliente
 * exige mandarle el `storage_path`, y la policy del bucket
 * (`vehicle_files_select_auth`) es `bucket_id = 'vehicle-files'` a secas — con
 * un path en la mano, cualquier autenticado firma cualquier objeto del bucket,
 * tenga o no alcance sobre ese vehículo. El único recorte por vehículo lo hace
 * la RLS de `vehicle_documents`, que es de donde sale el path. Resolviéndolo
 * acá, el browser solo conoce el `id` del documento y ni el path ni ninguna URL
 * sin firmar llegan nunca al HTML.
 *
 *   Response: { url, expiresAt, filename, mimeType }  |  { error: string }
 */
export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }

  const documentId = req.nextUrl.searchParams.get('doc')
  if (!documentId) {
    return NextResponse.json({ error: 'Falta el documento.' }, { status: 400 })
  }

  const signed = await getLogisticsFileUrl(documentId)
  if (!signed) {
    // Un documento fuera del alcance del caller y uno inexistente responden
    // igual: la RLS ya no lo devolvió, y distinguirlos filtraría qué archivos
    // existen.
    return NextResponse.json(
      { error: 'No se encontró el archivo.' },
      { status: 404 },
    )
  }

  return NextResponse.json(signed)
}
