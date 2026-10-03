import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { getPartDocumentSignedUrl } from '@/features/repuestos/queries/item-documents'

export const dynamic = 'force-dynamic'

/**
 * GET /api/repuestos/documento-url?doc=<uuid>
 *
 * URL firmada de UN archivo de un repuesto, pedida al abrirlo desde el drawer.
 * Solo transporte: la lectura vive en `queries/item-documents.ts`. Existe por la
 * misma razón que `/api/logistica/file-url`: firmar en el navegador exigiría
 * mandarle la ruta del objeto, y la política de lectura del bucket no discrimina
 * por repuesto. Acá el navegador sólo conoce el `id` del documento y el recorte
 * lo hace la RLS de `part_item_documents` (`parts.project.read`).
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

  const signed = await getPartDocumentSignedUrl(documentId)
  if (!signed) {
    // Uno fuera de alcance y uno inexistente responden igual: la RLS ya no lo
    // devolvió, y distinguirlos filtraría qué archivos existen.
    return NextResponse.json(
      { error: 'No se encontró el archivo.' },
      { status: 404 },
    )
  }
  return NextResponse.json(signed)
}
