'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Loader2, MailCheck } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { relativeTime } from '@/lib/dates'
import type { InvitationActionResult } from '@/features/configuracion/actions/invitation-actions'
import { invitationLinkState } from '@/features/configuracion/lib/invitations'
import type { AssignableRole } from '@/features/configuracion/queries/equipo'
import type {
  PendingInvitation,
  PendingInvitationsPage,
} from '@/features/configuracion/queries/invitations'
import type { Profile } from '@/types/database'

/** El query param de la página de invitaciones (`?invitaciones=2`). */
export const INVITATIONS_PAGE_PARAM = 'invitaciones'

function pageHref(page: number): string {
  return page <= 1 ? '?' : `?${INVITATIONS_PAGE_PARAM}=${page}`
}

/**
 * «Invitaciones pendientes»: correo, rol, quién invitó y hace cuánto salió el correo. Una pendiente con el enlace vencido lo
 * dice (`badge badge-rust`) y ofrece Reenviar; vigente va sin color. Revocar pide confirmación.
 *
 * Paginada de a 20 con el total exacto («1–20 de N») y la página en la URL. Las actions revalidan la pantalla: acá no hay
 * `router.refresh()`.
 */
export function PendingInvitations({
  data,
  roles,
  people,
  onResend,
  onRevoke,
}: {
  data: PendingInvitationsPage
  roles: AssignableRole[]
  people: Pick<Profile, 'id' | 'full_name'>[]
  onResend: (id: string) => Promise<InvitationActionResult>
  onRevoke: (id: string) => Promise<InvitationActionResult>
}) {
  const { confirm, dialog } = useConfirm()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'ok' | 'warn' | 'error'
    text: string
  } | null>(null)

  const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? '—'
  const inviterName = (id: string | null) =>
    id ? (people.find((p) => p.id === id)?.full_name ?? '—') : '—'

  async function run(
    id: string,
    action: (id: string) => Promise<InvitationActionResult>,
    okText: string,
  ) {
    setBusyId(id)
    setNotice(null)
    const res = await action(id)
    setBusyId(null)
    if (res.error) {
      setNotice({ tone: 'error', text: res.error })
    } else if (res.warning) {
      setNotice({ tone: 'warn', text: res.warning })
    } else {
      setNotice({ tone: 'ok', text: okText })
    }
  }

  async function revoke(inv: PendingInvitation) {
    const ok = await confirm(
      `¿Retirar la invitación a ${inv.email}? El enlace que ya recibió dejará de servir.`,
      { title: 'Retirar invitación', confirmLabel: 'Retirar' },
    )
    if (ok) {
      await run(inv.id, onRevoke, 'Invitación retirada.')
    }
  }

  const from = (data.page - 1) * data.pageSize + 1
  const to = from + data.rows.length - 1
  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize))

  if (data.total === 0 && !notice) {
    return null
  }

  return (
    <section className="space-y-3" data-testid="pending-invitations">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <MailCheck size={16} className="text-(--color-ink-faint)" />
          Invitaciones pendientes
          <span className="text-sm font-normal text-(--color-ink-faint)">
            ({data.total})
          </span>
        </h2>
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-xl border px-3 py-2 text-sm ${
            notice.tone === 'error'
              ? 'border-(--color-rust) bg-(--color-rust-soft) text-(--color-rust-ink)'
              : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft)'
          }`}
        >
          {notice.text}
        </p>
      )}

      <ul className="divide-y divide-(--color-line) overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
        {data.rows.map((inv) => {
          const expired = invitationLinkState(inv.lastSentAt) === 'expired'
          const busy = busyId === inv.id
          return (
            <li
              key={inv.id}
              data-testid="pending-invitation"
              data-email={inv.email}
              className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="break-all">{inv.email}</span>
                  {expired && (
                    <span className="badge badge-rust">Enlace vencido</span>
                  )}
                </p>
                <p className="text-[12.5px] text-(--color-ink-faint)">
                  {roleName(inv.roleId)} · invitó {inviterName(inv.invitedBy)} ·
                  enviada {relativeTime(inv.lastSentAt)}
                  {inv.sendCount > 1 ? ` (${inv.sendCount} envíos)` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(inv.id, onResend, 'Invitación reenviada.')}
                  className="btn btn-ghost btn-sm"
                  data-testid="resend-invitation"
                >
                  {busy && <Loader2 size={13} className="animate-spin" />}
                  Reenviar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => revoke(inv)}
                  className="btn btn-ghost btn-sm"
                  data-testid="revoke-invitation"
                >
                  Revocar
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      {data.total > data.pageSize && (
        <nav
          aria-label="Páginas de invitaciones"
          className="flex items-center justify-between text-sm text-(--color-ink-soft)"
        >
          <span>
            {from}–{to} de {data.total}
          </span>
          <span className="flex gap-2">
            {data.page > 1 ? (
              <Link
                href={pageHref(data.page - 1)}
                scroll={false}
                className="btn btn-ghost btn-sm"
              >
                <ChevronLeft size={14} /> Anteriores
              </Link>
            ) : null}
            {data.page < lastPage ? (
              <Link
                href={pageHref(data.page + 1)}
                scroll={false}
                className="btn btn-ghost btn-sm"
              >
                Siguientes <ChevronRight size={14} />
              </Link>
            ) : null}
          </span>
        </nav>
      )}
      {dialog}
    </section>
  )
}
