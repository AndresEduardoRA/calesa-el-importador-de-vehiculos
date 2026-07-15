'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Paperclip, Trash2, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import { useConfirm } from '@/components/ui/use-confirm'

const BUCKET = 'quote-files'
const KIND_LABEL: Record<string, string> = { invoice: 'Factura', other: 'Otro' }

export function QuoteAttachmentsSection({
  quoteId,
  attachments,
  canManage,
}: {
  quoteId: string
  attachments: QuoteAppraisalAttachment[]
  canManage: boolean
}) {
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

  return (
    <div className="card p-5">
      {dialog}
      <h3 className="mb-3 font-semibold">Adjuntos</h3>

      {attachments.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">Sin adjuntos.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <Paperclip
                  size={12}
                  className="shrink-0 text-(--color-ink-faint)"
                />
                {a.signedUrl ? (
                  <a
                    href={a.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate text-(--color-copper) hover:underline"
                  >
                    {a.filename}
                  </a>
                ) : (
                  <span className="truncate">{a.filename}</span>
                )}
                <span className="shrink-0 text-xs text-(--color-ink-faint)">
                  ({KIND_LABEL[a.kind] ?? a.kind})
                </span>
              </span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => handleDelete(a.id, a.storagePath)}
                  disabled={deletingId === a.id}
                  className="btn btn-icon btn-icon-danger shrink-0"
                  title="Eliminar"
                >
                  {deletingId === a.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-(--color-line) pt-3">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as 'invoice' | 'other')}
          className="select w-auto text-sm"
        >
          <option value="invoice">Factura</option>
          <option value="other">Otro</option>
        </select>
        <input
          ref={fileRef}
          type="file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              void handleUpload(file)
            }
          }}
          disabled={uploading}
          className="text-sm"
        />
        {uploading && (
          <Loader2
            size={14}
            className="animate-spin text-(--color-ink-faint)"
          />
        )}
        {!uploading && (
          <Upload size={14} className="text-(--color-ink-faint)" />
        )}
      </div>
    </div>
  )
}
