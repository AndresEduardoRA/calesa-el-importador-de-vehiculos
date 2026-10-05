import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import {
  toProjectWait,
  type DocumentRequirement,
  type DocumentStatus,
  type DocumentTypeOption,
  type PartDocument,
  type ProjectWait,
  type ProjectWaitRow,
} from '../lib/item-documents'

export type Supabase = Awaited<ReturnType<typeof createClient>>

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
 * Los archivos vivos de **los repuestos de un proyecto**, por la RLS de quien mira
 * (`parts.project.read`; las borradas no se leen). Acotada por el proyecto (el
 * filtro va sobre el repuesto embebido), no por una lista de ids de repuesto: un
 * `.in()` con todos los ids de un proyecto grande revienta la URL (CLAUDE.md,
 * «Acotar una query de seguimiento…»).
 */
export async function getProjectDocuments(
  supabase: Supabase,
  projectId: string,
): Promise<PartDocument[]> {
  const { data, error } = await supabase
    .from('part_item_documents')
    .select(
      'id, item_id, document_type_id, status, storage_path, filename, mime_type, size_bytes, notes, created_at, uploaded_by, reviewed_at, part_items!inner(project_id)',
    )
    .eq('part_items.project_id', projectId)
    .order('created_at')
    .order('id')
    .limit(API_MAX_ROWS)
  if (error) {
    throw new Error(`No se pudieron leer los documentos: ${error.message}`)
  }
  return (data ?? []).map((d) => ({
    id: d.id,
    itemId: d.item_id,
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

/**
 * Los requisitos de **documento** de todas las fases de repuestos. Es la
 * configuración del flujo (chica y de lectura abierta a `authenticated`), no una
 * lista que crezca con los repuestos: se lee entera.
 */
export async function getDocumentRequirements(
  supabase: Supabase,
): Promise<DocumentRequirement[]> {
  const { data, error } = await supabase
    .from('part_state_requirements')
    .select(
      'state_id, document_type_id, min_files, max_files, allowed_mime_types, is_blocking, part_document_types(name)',
    )
    .eq('kind', 'document')
  if (error) {
    throw new Error(
      `No se pudieron leer los requisitos de documento: ${error.message}`,
    )
  }
  const out: DocumentRequirement[] = []
  for (const r of data ?? []) {
    if (r.document_type_id == null) {
      continue
    }
    out.push({
      stateId: r.state_id,
      documentTypeId: r.document_type_id,
      documentTypeName: r.part_document_types?.name ?? '—',
      minFiles: r.min_files,
      maxFiles: r.max_files,
      allowedMimeTypes: r.allowed_mime_types,
      isBlocking: r.is_blocking,
    })
  }
  return out
}

/**
 * Las ESPERAS del proyecto a su vehículo (E2, docs/flujos-por-origen.md §3.3): por
 * `part_project_waits`, una consulta acotada al proyecto, con la RLS de quien mira. La regla
 * («llegó» a una fase de USA) es de la base: acá no se recalcula. Un proyecto externo, de
 * venta suelta o con el vehículo ilegible no devuelve fila (la espera no aplica). Un fallo no
 * es «sin esperas»: se registra, se reintenta una vez y, si sigue, lanza.
 */
export async function getProjectWaits(
  supabase: Supabase,
  projectId: string,
): Promise<ProjectWait[]> {
  const rows = await readWithRetry('part_project_waits', () =>
    supabase
      .rpc('part_project_waits', { p_project_ids: [projectId] })
      .returns<ProjectWaitRow[]>(),
  )
  return (rows ?? []).map(toProjectWait)
}

/** Los tipos de documento activos, en el orden del catálogo (para elegir al subir). */
export async function getDocumentTypes(
  supabase: Supabase,
): Promise<DocumentTypeOption[]> {
  const { data, error } = await supabase
    .from('part_document_types')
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

export interface SignedPartDocument {
  url: string
  /** `Date.now()`-compatible: cuándo deja de servir la URL. */
  expiresAt: number
  filename: string | null
  mimeType: string | null
}

/**
 * La URL firmada de UN documento, para abrirlo. El bucket es privado y su política
 * de lectura no discrimina por repuesto (`vehicle_files_select_auth` es por
 * bucket), así que el recorte lo hace la RLS de `part_item_documents`: sólo quien
 * lee la fila (`parts.project.read`, y no está borrada) obtiene la URL, y la
 * pantalla nunca conoce la ruta del objeto. Un documento que no se ve y uno que
 * no existe responden igual (`null`).
 */
export async function getPartDocumentSignedUrl(
  documentId: string,
): Promise<SignedPartDocument | null> {
  const supabase = await createClient()
  const { data: doc } = await supabase
    .from('part_item_documents')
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
