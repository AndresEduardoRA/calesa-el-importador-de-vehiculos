import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type {
  DocumentStatus,
  DocumentTypeOption,
} from '@/features/repuestos/lib/item-documents'
import type { ChinaDocument } from '../lib/unit-documents'

type Supabase = Awaited<ReturnType<typeof createClient>>

/** Techo de filas que devuelve la API en una sola respuesta (`max_rows`). */
const API_MAX_ROWS = 1000

/** Cuánto dura una URL firmada: lo que tarda en abrirse una pestaña. */
const SIGNED_URL_TTL_SECONDS = 60 * 10

const STATUSES: readonly DocumentStatus[] = [
  'pending',
  'uploaded',
  'approved',
  'rejected',
]

/**
 * Los archivos vivos de **una unidad**, por la RLS de quien mira (`china.unit.read`; las borradas no
 * se leen). Acotada por la unidad: es la query de seguimiento de la ficha, no una lista de ids.
 */
export async function getUnitDocuments(
  supabase: Supabase,
  unitId: string,
): Promise<ChinaDocument[]> {
  const { data, error } = await supabase
    .from('china_unit_documents')
    .select(
      'id, unit_id, document_type_id, status, storage_path, filename, mime_type, size_bytes, notes, created_at, uploaded_by, reviewed_at',
    )
    .eq('unit_id', unitId)
    .order('created_at')
    .order('id')
    .limit(API_MAX_ROWS)
  if (error) {
    throw new Error(`No se pudieron leer los documentos: ${error.message}`)
  }
  return (data ?? []).map((d) => ({
    id: d.id,
    unitId: d.unit_id,
    documentTypeId: d.document_type_id,
    status: STATUSES.find((s) => s === d.status) ?? 'pending',
    hasFile: d.storage_path != null,
    filename: d.filename,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    notes: d.notes,
    createdAt: d.created_at,
    uploadedBy: d.uploaded_by,
    reviewedAt: d.reviewed_at,
  }))
}

/** Los tipos de documento activos, en el orden del catálogo (para elegir al subir). */
export async function getDocumentTypes(
  supabase: Supabase,
): Promise<DocumentTypeOption[]> {
  const { data, error } = await supabase
    .from('china_document_types')
    .select('id, name')
    .eq('is_active', true)
    .order('sort_order')
    .order('name')
  if (error) {
    throw new Error(
      `No se pudieron leer los tipos de documento: ${error.message}`,
    )
  }
  return (data ?? []).map((t) => ({ id: t.id, name: t.name }))
}

export interface SignedChinaDocument {
  url: string
  /** `Date.now()`-compatible: cuándo deja de servir la URL. */
  expiresAt: number
  filename: string | null
  mimeType: string | null
}

/**
 * La URL firmada de UN documento, para abrirlo. El bucket es privado y su política de lectura no
 * discrimina por unidad (`vehicle_files_select_auth` es por bucket), así que el recorte lo hace la
 * RLS de `china_unit_documents`: sólo quien lee la fila (`china.unit.read`, y no está borrada)
 * obtiene la URL, y la pantalla nunca conoce la ruta del objeto. Un documento que no se ve y uno que
 * no existe responden igual (`null`).
 */
export async function getChinaDocumentSignedUrl(
  documentId: string,
): Promise<SignedChinaDocument | null> {
  const supabase = await createClient()
  const { data: doc } = await supabase
    .from('china_unit_documents')
    .select('storage_path, filename, mime_type')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc?.storage_path) {
    return null
  }
  const { data: signed } = await supabase.storage
    .from('vehicle-files')
    .createSignedUrl(doc.storage_path, SIGNED_URL_TTL_SECONDS)
  if (!signed?.signedUrl) {
    return null
  }
  return {
    url: signed.signedUrl,
    expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
    filename: doc.filename,
    mimeType: doc.mime_type,
  }
}
