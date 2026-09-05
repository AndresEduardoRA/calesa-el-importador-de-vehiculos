import { RoleBadge } from '@/components/ui/ui'
import { cn, initials, roleLabelOf } from '@/lib/utils'
import type { ChatConversationRosterMember } from '@/features/chat/types'

/**
 * Roster del panel de detalle. Un bloqueado o dado de baja se muestra como
 * tal (badge + fila atenuada), nunca se filtra ni se disfraza de activo —
 * "Equipo completo" los incluye a propósito
 * (`createEveryoneConversation`/seed). Mismo tratamiento visual que
 * `equipo-table.tsx`/`equipo-card-list.tsx` (`badge badge-rust` +
 * `opacity-65`) para no inventar un segundo lenguaje de "inactivo" en el
 * repo.
 */
export function MemberRosterList({
  members,
}: {
  members: ChatConversationRosterMember[]
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {members.map((m) => {
        const dim = m.is_blocked || !m.is_active
        return (
          <div
            key={m.id}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-1 py-1.5',
              dim && 'opacity-65',
            )}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-[10.5px] font-semibold text-(--color-ink-soft)">
              {initials(m.full_name)}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px]">
              {m.full_name}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {m.is_blocked ? (
                <span className="badge badge-rust text-[10px]">Bloqueado</span>
              ) : (
                !m.is_active && (
                  <span className="badge text-[10px]">Dado de baja</span>
                )
              )}
              <RoleBadge role={{ key: m.role, name: roleLabelOf(m.role) }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
