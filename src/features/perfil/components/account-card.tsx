import { Calendar, CheckCircle2, Key, Mail } from 'lucide-react'
import type { Profile } from '@/types/database'

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="flex items-start gap-2.5 border-b border-(--color-line)/60 py-3 last:border-0">
      <span className="mt-0.5 shrink-0 text-(--color-ink-faint)">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
          {label}
        </p>
        <div className="mt-0.5 break-all text-sm text-(--color-ink)">
          {value}
        </div>
      </div>
    </div>
  )
}

export function AccountCard({ profile }: { profile: Profile }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
      <div className="border-b border-(--color-line) bg-(--color-surface) px-4.5 py-3.5">
        <p className="text-[13px] font-semibold">Cuenta</p>
      </div>
      <div className="px-4.5">
        <InfoRow
          icon={<Mail size={14} />}
          label="Correo electrónico"
          value={profile.email}
        />
        <InfoRow
          icon={<CheckCircle2 size={14} />}
          label="Estado"
          value={
            profile.is_active ? (
              <span className="flex items-center gap-1.5 text-(--color-pine-ink)">
                <span className="h-1.5 w-1.5 rounded-full bg-(--color-pine)" />
                Activo
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-(--color-ink-faint)">
                <span className="h-1.5 w-1.5 rounded-full bg-(--color-ink-faint)" />
                Inactivo
              </span>
            )
          }
        />
        <InfoRow
          icon={<Calendar size={14} />}
          label="Miembro desde"
          value={new Date(profile.created_at).toLocaleDateString('es-BO', {
            timeZone: 'America/La_Paz',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        />
        <InfoRow
          icon={<Key size={14} />}
          label="ID de cuenta"
          value={
            <span className="font-mono text-xs text-(--color-ink-faint)">
              {profile.id.slice(0, 8)}…
            </span>
          }
        />
      </div>
    </div>
  )
}
