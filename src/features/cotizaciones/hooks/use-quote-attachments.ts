'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useConfirm } from '@/components/ui/use-confirm'

const BUCKET = 'quote-files'

/**
 * Subida y borrado de adjuntos de una cotización (storage + tabla
 * `quote_attachments`, con el cliente supabase del navegador). La presentación
 * (lista + formulario) vive en `QuoteAttachmentsSection`.
 */
export function useQuoteAttachments(quoteId: string) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<'invoice' | 'other'>('invoice')
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  async function handleUpload(file: File) {
    setUploading(true)
    const supabase = createClient()
    const path = `${quoteId}/${Date.now()}-${file.name}`
    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, {
        upsert: false,
        ...(file.type ? { contentType: file.type } : {}),
      })
    if (upErr) {
      setUploading(false)
      toast.error(upErr.message)
      return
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
      uploaded_by: user?.id,
    })
    setUploading(false)
    if (insErr) {
      toast.error(insErr.message)
      return
    }
    toast.success('Adjunto subido')
    if (fileRef.current) {
      fileRef.current.value = ''
    }
    router.refresh()
  }

  async function handleDelete(id: string, storagePath: string) {
    if (!(await confirm('¿Eliminar este adjunto?'))) {
      return
    }
    setDeletingId(id)
    const supabase = createClient()
    await supabase.storage.from(BUCKET).remove([storagePath])
    const { error } = await supabase
      .from('quote_attachments')
      .delete()
      .eq('id', id)
    setDeletingId(null)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Adjunto eliminado')
    router.refresh()
  }

  return {
    fileRef,
    kind,
    setKind,
    uploading,
    deletingId,
    handleUpload,
    handleDelete,
    dialog,
  }
}
