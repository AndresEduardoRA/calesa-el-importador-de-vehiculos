import Link from 'next/link'
import { contrastText, cn } from '@/lib/utils'
import type { LeadType, UserRole } from '@/types/database'
import { InfoButton } from '@/components/layout/info-button'

export function Card({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <div className={cn('card', className)}>{children}</div>
}

export function PageHeader({
  kicker,
  title,
  subtitle,
  action,
}: {
  kicker?: string
  title: string
  subtitle?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        {kicker && <p className="kicker mb-2">{kicker}</p>}
        <h1 className="text-3xl font-bold leading-none">{title}</h1>
        {subtitle && (
          <p className="mt-3 max-w-2xl text-sm text-[var(--color-ink-soft)]">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  )
}

/** A colored state pill (uses the state's stored color). */
export function StatePill({
  name,
  color,
}: {
  name: string | null
  color?: string | null | undefined
}) {
  if (!name) {
    return (
      <span className="badge text-[var(--color-ink-faint)]">Sin estado</span>
    )
  }
  const bg = color ?? '#6b7280'
  return (
    <span
      className="badge border-transparent"
      style={{ backgroundColor: bg, color: contrastText(bg) }}
    >
      {name}
    </span>
  )
}

export function LeadTypeBadge({ type }: { type: LeadType }) {
  if (type === 'client') {
    return (
      <span
        className="badge border-transparent"
        style={{
          background: 'var(--color-pine-soft)',
          color: 'var(--color-pine)',
        }}
      >
        Cliente
      </span>
    )
  }
  if (type === 'prospect') {
    return (
      <span
        className="badge"
        style={{
          background: 'var(--color-surface-2)',
          borderColor: 'var(--color-line-strong)',
          color: 'var(--color-ink-soft)',
        }}
      >
        Prospecto
      </span>
    )
  }
  return (
    <span
      className="badge"
      style={{
        background: 'var(--color-surface-3)',
        borderColor: 'var(--color-line-strong)',
        color: 'var(--color-ink-faint)',
      }}
    >
      Lead
    </span>
  )
}

const roleStyle: Record<UserRole, string> = {
  owner: 'border-transparent',
  admin: 'border-transparent',
  advisor: 'border-transparent',
}
const roleBg: Record<UserRole, { bg: string; fg: string; label: string }> = {
  owner: {
    bg: 'var(--color-copper-soft)',
    fg: 'var(--color-copper-dark)',
    label: 'Dueño',
  },
  admin: {
    bg: 'var(--color-pine-soft)',
    fg: 'var(--color-pine)',
    label: 'Admin',
  },
  advisor: {
    bg: 'var(--color-surface-2)',
    fg: 'var(--color-ink-soft)',
    label: 'Asesor',
  },
}
export function RoleBadge({ role }: { role: UserRole }) {
  const r = roleBg[role]
  return (
    <span
      className={cn('badge', roleStyle[role])}
      style={{ background: r.bg, color: r.fg }}
    >
      {r.label}
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)]/50 px-6 py-16 text-center">
      {icon && <div className="mb-3 text-[var(--color-ink-faint)]">{icon}</div>}
      <h3 className="text-lg font-semibold">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-[var(--color-ink-soft)]">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  accent?: boolean
}) {
  return (
    <Card className="p-5">
      <p className="kicker">{label}</p>
      <p
        className={cn(
          'tabular mt-3 text-3xl font-semibold leading-none',
          accent && 'text-[var(--color-copper)]',
        )}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-2 text-xs text-[var(--color-ink-faint)]">{hint}</p>
      )}
    </Card>
  )
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm text-[var(--color-ink-soft)] hover:text-[var(--color-copper)]"
    >
      <span aria-hidden>←</span> {label}
    </Link>
  )
}

export function Field({
  label,
  children,
  hint,
  info,
}: {
  label: string
  children: React.ReactNode
  hint?: string | undefined
  info?: string | undefined
}) {
  return (
    <div>
      <label
        className="label"
        style={
          info
            ? { display: 'flex', alignItems: 'center', gap: '4px' }
            : undefined
        }
      >
        {label}
        {info && <InfoButton label={label} info={info} />}
      </label>
      {children}
      {hint && (
        <p className="mt-1 text-xs text-[var(--color-ink-faint)]">{hint}</p>
      )}
    </div>
  )
}
