import { createClient } from '@/lib/supabase/client'
import {
  buildPartDocumentPath,
  validateDocumentFile,
  type DocumentRequirement,
} from '../lib/item-documents'

/**
 * Subir, revisar y borrar los archivos de un repuesto **desde el navegador**
 * (`bodySizeLimit` de las server actions es 2 MB). Comparte el bucket
 * `vehicle-files` con logística y vive bajo `parts/`: las políticas de
 * storage por prefijo dejan subir y borrar ahí sólo con `parts.document.write`.
 *
 * Las **cuatro capas contra archivos huérfanos** de .claude/rules/imagenes.md, aplicadas a una
 * subida de documentos:
 *
 *  1. **Commit diferido** — los `File` viven en el estado de la pantalla
 *     (`ItemDocumentsPanel`) y llegan acá recién al confirmar. Cancelar no deja
 *     nada en el bucket, y por eso no hace falta ningún TTL.
 *  2. **Rollback** — si la fila falla después de subir el objeto, se borra el
 *     objeto.
 *  3. **Refcount** — antes de ese borrado se le pregunta a la base si alguna fila
 *     referencia el objeto (`storage_object_refcount`, el mapa único de quién
 *     referencia qué). Quién cuenta es la base y no esta función: si la fila SÍ se
 *     escribió pero la respuesta se perdió (un corte justo ahí), borrar el objeto
 *     dejaría un documento roto. Ante la duda, el objeto se queda.
 *  4. **Cascada al borrar el registro** — no existe: un repuesto con documentos no
 *     se puede borrar (FK RESTRICT) y borrar un documento es suave y no toca
 *     Storage (la fila y el objeto quedan: un archivo aprobado que habilitó una
 *     fase es evidencia). Ver la cabecera de la migración 20261002290000.
 *
 * **No se comprimen documentos**: comprimir un DUI escaneado destruye evidencia
 * legal de forma irreversible. Eso es sólo para fotos (`@/lib/images/compress`).
 */

const BUCKET = 'vehicle-files'

export interface UploadPartDocumentInput {
  projectId: string
  itemId: string
  documentTypeId: string
  file: File
  /** El requisito que se está cumpliendo, para validar el formato. */
  requirement?: Pick<DocumentRequirement, 'allowedMimeTypes'> | null
}

/** Sube el archivo al bucket y registra el documento del repuesto. */
export async function uploadPartDocument({
  projectId,
  itemId,
  documentTypeId,
  file,
  requirement = null,
}: UploadPartDocumentInput): Promise<{ error?: string }> {
  const invalid = validateDocumentFile(file, requirement)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = createClient()
  const path = buildPartDocumentPath(
    projectId,
    itemId,
    file.name,
    crypto.randomUUID(),
  )
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      upsert: false,
      ...(file.type ? { contentType: file.type } : {}),
    })
  if (upErr) {
    return { error: upErr.message }
  }

  // `uploaded_by` lo pone la base (trigger): acá no se manda.
  const { error: insErr } = await supabase.from('part_item_documents').insert({
    item_id: itemId,
    document_type_id: documentTypeId,
    status: 'uploaded',
    storage_path: path,
    filename: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
  })
  if (insErr) {
    await removeIfUnreferenced(path)
    return { error: insErr.message }
  }
  return {}
}

/**
 * Capas 2 y 3: borra el objeto sólo si ninguna fila lo referencia. Un error al
 * contar, o una cuenta que no es un número, **no es cero**: el objeto se queda.
 */
async function removeIfUnreferenced(path: string): Promise<void> {
  const supabase = createClient()
  const { data: refs, error } = await supabase.rpc('storage_object_refcount', {
    p_bucket: BUCKET,
    p_path: path,
  })
  if (error || typeof refs !== 'number') {
    return
  }
  if (refs === 0) {
    await supabase.storage.from(BUCKET).remove([path])
  }
}

/** Aprueba o rechaza un documento ya subido (sella `reviewed_by` la base). */
export async function setPartDocumentStatus(
  id: string,
  status: 'approved' | 'rejected',
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('part_item_documents')
    .update({ status })
    .eq('id', id)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  // Sin permiso, la RLS filtra la fila y el UPDATE no toca nada ni falla.
  if (!data || data.length === 0) {
    return { error: 'No tenés permiso para revisar este documento.' }
  }
  return {}
}

/**
 * Borrado **suave**: la fila queda con `deleted_at` y el objeto de Storage NO se
 * toca (ver la capa 4 de arriba). La única puerta es la RPC.
 */
export async function deletePartDocument(
  id: string,
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { error } = await supabase.rpc('delete_part_item_document', {
    p_document_id: id,
  })
  return error ? { error: error.message } : {}
}

/**
 * Una URL firmada para ver el archivo (el bucket es privado). Se pide por **id de
 * documento** a `/api/repuestos/documento-url`: firmar acá exigiría la ruta del
 * objeto, y la política de lectura del bucket no discrimina por repuesto.
 */
export async function fetchPartDocumentUrl(
  documentId: string,
): Promise<{ url?: string; error?: string }> {
  try {
    const res = await fetch(
      `/api/repuestos/documento-url?doc=${encodeURIComponent(documentId)}`,
    )
    const body = (await res.json()) as { url?: string; error?: string }
    if (!res.ok || !body.url) {
      return { error: body.error ?? 'No se pudo abrir el archivo.' }
    }
    return { url: body.url }
  } catch {
    return { error: 'No se pudo abrir el archivo.' }
  }
}
