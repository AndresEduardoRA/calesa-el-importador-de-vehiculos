import { createClient } from '@/lib/supabase/client'

const BUCKET = 'quote-files'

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
