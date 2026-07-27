'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  deleteQuoteAttachment,
  uploadQuoteAttachment,
} from '@/features/cotizaciones/queries/quote-attachments.client'

/**
 * Subida y borrado de adjuntos de una cotización. Las queries (storage + tabla)
 * viven en `queries/quote-attachments.client`; la presentación en
 * `QuoteAttachmentsSection`.
 *
 * `onChanged` lo usa el drawer, cuya lista de adjuntos viene de un fetch cliente
 * y no la refresca `router.refresh()`.
 */
export function useQuoteAttachments(
  quoteId: string,
  onChanged?: (() => void) | undefined,
) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<'invoice' | 'other'>('invoice')
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const { confirm, dialog } = useConfirm()

  async function handleUpload(file: File) {
    setUploading(true)
    const res = await uploadQuoteAttachment({ quoteId, file, kind })
    setUploading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Adjunto subido')
    if (fileRef.current) {
      fileRef.current.value = ''
    }
    if (onChanged) {
      onChanged()
    } else {
      router.refresh()
    }
  }

  async function handleDelete(id: string, storagePath: string) {
    if (!(await confirm('¿Eliminar este adjunto?'))) {
      return
    }
    setDeletingId(id)
    const res = await deleteQuoteAttachment(id, storagePath)
    setDeletingId(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Adjunto eliminado')
    if (onChanged) {
      onChanged()
    } else {
      router.refresh()
    }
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
