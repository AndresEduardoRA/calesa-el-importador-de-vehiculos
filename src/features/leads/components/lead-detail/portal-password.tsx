'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Loader2, Copy, Check } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

export function PortalPassword({
  onRotate,
  leadPhone,
  leadName,
}: {
  onRotate: () => Promise<{ ok?: boolean; error?: string; password?: string }>
  leadPhone: string
  leadName: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pwd, setPwd] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  function close() {
    setOpen(false)
    setPwd(null)
    setCopied(false)
  }

  async function rotate() {
    setBusy(true)
    const res = await onRotate()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      close()
      return
    }
    setPwd(res.password ?? null)
  }

  function copy() {
    if (!pwd) {
      return
    }
    navigator.clipboard.writeText(pwd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  function buildWaUrl() {
    if (!pwd || !leadPhone) {
      return null
    }
    const number = leadPhone.replace(/\D/g, '')
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
    const text = encodeURIComponent(
      `Hola ${leadName}, tu acceso al portal de cliente es:\nTeléfono: ${leadPhone}\nContraseña: ${pwd}\nIngresa en: ${siteUrl}/login`,
    )
    return `https://wa.me/${number}?text=${text}`
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <KeyRound size={14} /> Generar contraseña de portal
      </button>

      <Modal open={open} onClose={close} title="Portal del cliente" size="sm">
        {!pwd ? (
          <div className="space-y-4">
            <p className="text-sm text-(--color-ink-soft)">
              Se generará una nueva contraseña para el acceso al portal del
              cliente. La contraseña anterior quedará inválida.
            </p>
            <div className="flex gap-2">
              <button
                onClick={rotate}
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <KeyRound size={14} />
                )}
                Confirmar
              </button>
              <button onClick={close} className="btn btn-ghost btn-sm">
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded border border-(--color-copper) bg-copper-soft px-3 py-2">
              <code className="tabular flex-1 text-sm font-semibold text-(--color-copper-dark)">
                {pwd}
              </code>
              <button
                onClick={copy}
                className="text-(--color-copper-dark)"
                aria-label="Copiar"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            <p className="text-xs text-(--color-ink-faint)">
              Cópiala ahora: por seguridad no se vuelve a mostrar.
            </p>
            {buildWaUrl() && (
              <a
                href={buildWaUrl()!}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm w-full"
              >
                Enviar por WhatsApp
              </a>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
