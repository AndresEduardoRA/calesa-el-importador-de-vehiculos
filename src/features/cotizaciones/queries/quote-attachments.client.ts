import { createClient } from '@/lib/supabase/client'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'

const BUCKET = 'quote-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

/**
 * Adjuntos de la cotización, ya con su signed URL de descarga (1 h).
 * Fetch on-demand desde el drawer (RLS bajo la sesión del browser).
 */
export async function fetchQuoteAttachments(
  quoteId: string,
): Promise<QuoteAppraisalAttachment[]> {
  const supabase = createClient()
  const { data: rows } = await supabase
    .from('quote_attachments')
    .select(
      'id, kind, storage_path, filename, mime_type, size_bytes, created_at',
    )
    .eq('quote_id', quoteId)
    .order('created_at', { ascending: false })

  return Promise.all(
    (rows ?? []).map(async (a) => {
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(a.storage_path, SIGNED_URL_TTL_SECONDS)
      return {
        id: a.id,
        filename: a.filename ?? a.storage_path.split('/').pop() ?? 'archivo',
        kind: a.kind,
        sizeBytes: a.size_bytes,
        createdAt: a.created_at,
        signedUrl: signed?.signedUrl ?? null,
        storagePath: a.storage_path,
      }
    }),
  )
}

/** Sube el archivo al bucket y registra el adjunto de la cotización. */
export async function uploadQuoteAttachment({
  quoteId,
  file,
  kind,
}: {
  quoteId: string
  file: File
  kind: 'invoice' | 'other'
}): Promise<{ error?: string }> {
  const supabase = createClient()
  const path = `${quoteId}/${Date.now()}-${file.name}`
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      upsert: false,
      ...(file.type ? { contentType: file.type } : {}),
    })
  if (upErr) {
    return { error: upErr.message }
  }
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { error: insErr } = await supabase.from('quote_attachments').insert({
    quote_id: quoteId,
    kind,
    storage_path: path,
    filename: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
    uploaded_by: user?.id ?? null,
  })
  if (insErr) {
    // Sin fila que lo referencie el objeto quedaría huérfano en el bucket.
    await supabase.storage.from(BUCKET).remove([path])
    return { error: insErr.message }
  }
  return {}
}

/** Borra el objeto del bucket y su fila en `quote_attachments`. */
export async function deleteQuoteAttachment(
  id: string,
  storagePath: string,
): Promise<{ error?: string }> {
  const supabase = createClient()
  await supabase.storage.from(BUCKET).remove([storagePath])
  const { error } = await supabase
    .from('quote_attachments')
    .delete()
    .eq('id', id)
  return error ? { error: error.message } : {}
}
