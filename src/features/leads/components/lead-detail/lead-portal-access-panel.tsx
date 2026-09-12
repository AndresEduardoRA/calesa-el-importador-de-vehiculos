'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Copy, KeyRound, Loader2, ShieldAlert } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import type { LeadPortalStatus } from '@/features/leads/queries/lead-portal-access'
import type { ActionResult } from '@/features/leads/types'

type GrantMode = 'grant' | 'reset' | 'reactivate'

const GRANT_COPY: Record<
  GrantMode,
  { title: string; button: string; warning: (code: string | null) => string }
> = {
  grant: {
    title: 'Dar acceso al portal',
    button: 'Dar acceso al portal',
    warning: () =>
      'El código lo genera el sistema. Dictale la clave al cliente por teléfono; en su primer ingreso el portal lo va a obligar a cambiarla.',
  },
  reset: {
    title: 'Resetear clave',
    button: 'Resetear clave',
    warning: (code) =>
      `Esto va a reemplazar la clave actual. El código ${code} se mantiene.`,
  },
  reactivate: {
    title: 'Reactivar acceso',
    button: 'Dar acceso al portal',
    warning: (code) =>
      `Esto va a reactivar el acceso con el mismo código ${code}. Vas a tener que dictarle al cliente una clave nueva.`,
  },
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copiado')
  } catch {
    toast.error('No se pudo copiar')
  }
}

export function LeadPortalAccessPanel({
  status,
  onGrant,
  onRevoke,
}: {
  status: LeadPortalStatus | null
  onGrant: (password: string) => Promise<ActionResult>
  onRevoke: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [formMode, setFormMode] = useState<GrantMode | null>(null)
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const [resultCode, setResultCode] = useState<string | null>(null)

  const isLocked =
    status?.locked_until != null && new Date(status.locked_until) > new Date()

  function closeForm() {
    setFormMode(null)
    setPassword('')
  }

  async function submitGrant() {
    setSaving(true)
    const res = await onGrant(password)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    closeForm()
    if (res.portalCode) {
      setResultCode(res.portalCode)
    }
    router.refresh()
  }

  async function handleRevoke() {
    const ok = await confirm(
      'El cliente va a perder el acceso al portal. ¿Confirmás?',
      { title: 'Revocar acceso', confirmLabel: 'Revocar' },
    )
    if (!ok) {
      return
    }
    setRevoking(true)
    const res = await onRevoke()
    setRevoking(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Acceso revocado')
    router.refresh()
  }

  const copy = formMode ? GRANT_COPY[formMode] : null

  return (
    <div className="space-y-2.5">
      <h3 className="m-0 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.07em] text-(--color-ink-faint) uppercase">
        <KeyRound size={12} /> Portal del cliente
      </h3>

      {status == null && (
        <>
          <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
            Sin acceso al portal.
          </p>
          <button
            type="button"
            onClick={() => setFormMode('grant')}
            className="btn btn-ghost btn-sm"
          >
            Dar acceso al portal
          </button>
        </>
      )}

      {status != null && status.is_enabled && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyToClipboard(status.access_code)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-(--color-surface-2) px-2.5 py-1 font-mono text-[12.5px] text-(--color-ink)"
              title="Copiar código"
            >
              {status.access_code}
              <Copy size={11} className="text-(--color-ink-faint)" />
            </button>
          </div>
          <p className="m-0 text-[11.5px] text-(--color-ink-faint)">
            Último ingreso:{' '}
            {status.last_login_at ? fmtDateTime(status.last_login_at) : 'Nunca'}
          </p>
          {isLocked && (
            <p className="m-0 flex items-center gap-1.5 text-[11.5px] text-(--color-rust-ink)">
              <ShieldAlert size={12} /> Bloqueado por intentos fallidos hasta{' '}
              {fmtDateTime(status.locked_until)}.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFormMode('reset')}
              className="btn btn-ghost btn-sm"
            >
              Resetear clave
            </button>
            <button
              type="button"
              onClick={handleRevoke}
              disabled={revoking}
              className="btn btn-ghost btn-sm text-(--color-rust-ink)"
            >
              {revoking && <Loader2 size={13} className="animate-spin" />}{' '}
              Revocar acceso
            </button>
          </div>
        </div>
      )}

      {status != null && !status.is_enabled && (
        <div className="space-y-2">
          <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
            Acceso revocado
            {status.revoked_at ? ` el ${fmtDate(status.revoked_at)}` : ''}.
          </p>
          <button
            type="button"
            onClick={() => setFormMode('reactivate')}
            className="btn btn-ghost btn-sm"
          >
            Dar acceso al portal
          </button>
        </div>
      )}

      {copy && (
        <Modal open onClose={closeForm} title={copy.title} size="sm">
          <div className="space-y-3">
            <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
              {copy.warning(status?.access_code ?? null)}
            </p>
            <Field label="Clave (mínimo 8 caracteres)">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                className="input"
                autoFocus
              />
            </Field>
            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="button"
                onClick={submitGrant}
                disabled={saving || password.length < 8}
                className="btn btn-copper btn-sm"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}{' '}
                {copy.button}
              </button>
              <button
                type="button"
                onClick={closeForm}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Modal>
      )}

      {resultCode && (
        <Modal
          open
          onClose={() => setResultCode(null)}
          title="Acceso listo"
          size="sm"
        >
          <div className="space-y-3">
            <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
              Dictale al cliente este código y la clave por teléfono. En su
              primer ingreso el portal lo va a obligar a cambiarla.
            </p>
            <button
              type="button"
              onClick={() => copyToClipboard(resultCode)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-2) px-3 py-2.5 font-mono text-lg text-(--color-ink)"
            >
              {resultCode}
              <Copy size={14} className="text-(--color-ink-faint)" />
            </button>
            <button
              type="button"
              onClick={() => setResultCode(null)}
              className="btn btn-copper btn-sm w-full justify-center"
            >
              Listo
            </button>
          </div>
        </Modal>
      )}

      {confirmDialog}
    </div>
  )
}
