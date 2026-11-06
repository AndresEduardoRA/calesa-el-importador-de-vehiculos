'use client'

import { useState } from 'react'
import { Loader2, AlertCircle } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import type { InvitationActionResult } from '@/features/configuracion/actions/invitation-actions'
import {
  invitableRoleOptions,
  isValidInviteEmail,
} from '@/features/configuracion/lib/invitations'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'

/**
 * Invitar a una persona con un rol base. Los roles que el invitador no domina aparecen deshabilitados, con el motivo; el
 * servidor los rechaza igual (`team_invitation_create`), esto sólo evita ofrecer lo que va a fallar.
 *
 * La action revalida `/configuracion/equipo`: al terminar no hay `router.refresh()`.
 */
export function InviteMemberModal({
  open,
  onClose,
  roles,
  onInvite,
}: {
  open: boolean
  onClose: () => void
  roles: AssignableRole[]
  onInvite: (email: string, roleId: string) => Promise<InvitationActionResult>
}) {
  const options = invitableRoleOptions(roles)
  // El rol por defecto es el más bajo que puede elegir (el último de la lista que no está deshabilitado).
  const defaultRoleId =
    [...options].reverse().find((o) => !o.disabled)?.id ?? ''

  const [email, setEmail] = useState('')
  const [roleId, setRoleId] = useState(defaultRoleId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  function close() {
    setEmail('')
    setRoleId(defaultRoleId)
    setError(null)
    setSentTo(null)
    onClose()
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isValidInviteEmail(email)) {
      setError('Escribe un correo válido.')
      return
    }
    if (!roleId) {
      setError('Elige el rol con el que entrará.')
      return
    }
    setSaving(true)
    const res = await onInvite(email, roleId)
    setSaving(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setSentTo(email.trim().toLowerCase())
    setEmail('')
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Invitar persona"
      subtitle="Recibirá un correo para elegir su contraseña"
      size="sm"
    >
      {sentTo ? (
        <div className="space-y-4" data-testid="invite-sent">
          <p className="text-sm">
            Le enviamos la invitación a{' '}
            <strong className="break-all">{sentTo}</strong>. El enlace sirve una
            sola vez y vence en 1 hora; si vence, puedes reenviarla desde la
            lista de invitaciones pendientes.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSentTo(null)}
            >
              Invitar a otra persona
            </button>
            <button
              type="button"
              className="btn btn-copper btn-sm"
              onClick={close}
            >
              Listo
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Correo electrónico">
            <input
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="persona@correo.com"
              autoComplete="off"
              required
              data-testid="invite-email"
            />
          </Field>

          <Field
            label="Rol"
            hint="Los roles adicionales se agregan después de que acepte, desde su ficha."
          >
            <select
              className="select"
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              data-testid="invite-role"
            >
              {options.map((o) => (
                <option
                  key={o.id}
                  value={o.id}
                  disabled={o.disabled}
                  title={o.reason ?? undefined}
                >
                  {o.name}
                  {o.disabled ? ' — no disponible' : ''}
                </option>
              ))}
            </select>
          </Field>
          {options.some((o) => o.disabled) && (
            <p className="text-xs text-(--color-ink-soft)">
              Los roles «no disponibles» incluyen permisos que tú no tienes, así
              que no puedes invitar con ellos.
            </p>
          )}

          {error && (
            <div
              role="alert"
              data-testid="invite-error"
              className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust-ink)"
            >
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={close}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
              data-testid="invite-submit"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              Enviar invitación
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
