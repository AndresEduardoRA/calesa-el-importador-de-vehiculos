'use client'

import { useState } from 'react'
import { Loader2, Globe } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { PublicProfileChecklist } from './public-profile-checklist'
import { PublicProfileFields } from './public-profile-fields'
import {
  missingToPublish,
  type PublicProfileInput,
} from '@/features/configuracion/lib/public-profile'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { Profile } from '@/types/database'

/**
 * Tarjeta «Perfil público del sitio» del `PersonDrawer`: el interruptor, la
 * lista de «aparece en el sitio» y (sólo para asesores) los datos públicos.
 * Dueña del estado del interruptor; el checklist y los campos son hijos.
 *
 * El interruptor **no se puede prender** a un asesor sin handle o sin WhatsApp
 * público (se dice qué falta); **apagar nunca se bloquea**. El servidor lo
 * vuelve a decidir (`setPublicProfile`).
 */
export function PublicProfileCard({
  user,
  onSetPublicProfile,
  onUpdatePublicProfile,
}: {
  user: Profile
  onSetPublicProfile: (
    userId: string,
    isPublic: boolean,
  ) => Promise<EquipoActionResult>
  onUpdatePublicProfile: (
    userId: string,
    input: PublicProfileInput,
  ) => Promise<EquipoActionResult>
}) {
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isAdvisor = user.role === 'advisor'
  const missing = user.is_public_profile ? [] : missingToPublish(user)
  const cannotTurnOn = missing.length > 0

  async function toggle() {
    const turningOn = !user.is_public_profile
    if (turningOn) {
      const advisorNote = isAdvisor
        ? ' También va a aparecer en la página de asesores del sitio.'
        : ''
      const ok = await confirm(
        `Su nombre y foto van a poder mostrarse en el sitio público (por ahora, como autor de una guía).${advisorNote}`,
        { title: 'Hacer público el perfil', confirmLabel: 'Confirmar' },
      )
      if (!ok) {
        return
      }
    }
    setBusy(true)
    setError(null)
    const res = await onSetPublicProfile(user.id, turningOn)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
  }

  return (
    <div className="card space-y-3 p-4">
      {confirmDialog}
      <p className="kicker mb-1 flex items-center gap-1.5">
        <Globe size={13} /> Perfil público del sitio
      </p>
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={user.is_public_profile}
          onChange={toggle}
          disabled={busy || cannotTurnOn}
        />
        <span>
          <strong className="text-(--color-ink)">
            Puede firmar guías del blog
          </strong>{' '}
          con su nombre y foto.
          {isAdvisor ? (
            <>
              {' '}
              Con usuario (handle) y WhatsApp público cargados, además lo
              publica en la página de asesores del sitio: es el mismo
              interruptor a propósito.
            </>
          ) : (
            <>
              {' '}
              No lo lista en la página de asesores — esa es solo para asesores.
            </>
          )}
        </span>
      </label>
      {cannotTurnOn && (
        <p className="text-xs text-(--color-copper-ink)">
          Todavía no se puede activar: falta cargar {missing.join(' y ')}.
          Completá los datos públicos de abajo y guardalos.
        </p>
      )}
      {isAdvisor && user.public_whatsapp == null && (
        <p className="text-xs text-(--color-ink-soft)">
          El WhatsApp también lo puede cargar el propio asesor desde su perfil (
          <strong>/perfil</strong>, «Redes y contacto»): es el mismo número.
        </p>
      )}
      {busy && (
        <Loader2 size={13} className="animate-spin text-(--color-ink-faint)" />
      )}
      {error && (
        <p role="alert" className="text-xs text-(--color-rust-ink)">
          {error}
        </p>
      )}

      <PublicProfileChecklist user={user} />

      {isAdvisor ? (
        <PublicProfileFields
          key={user.id}
          user={user}
          onSave={onUpdatePublicProfile}
        />
      ) : (
        <p className="text-xs text-(--color-ink-faint)">
          Usuario, cargo y WhatsApp públicos se cargan sólo para asesores.
        </p>
      )}
    </div>
  )
}
