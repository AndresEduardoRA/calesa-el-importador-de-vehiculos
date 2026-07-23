'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/types/database'
import { setPerspective } from '@/lib/layout/perspective-actions'

export function PerspectiveSwitcher({
  current,
  allowed,
  labels,
  collapsed = false,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}: {
  current: UserRole
  allowed: UserRole[]
  labels: Record<UserRole, string>
  collapsed?: boolean
  onMouseEnter?: (event: React.MouseEvent<HTMLElement>) => void
  onMouseLeave?: (event: React.MouseEvent<HTMLElement>) => void
  onFocus?: (event: React.FocusEvent<HTMLElement>) => void
  onBlur?: (event: React.FocusEvent<HTMLElement>) => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  // Advisor (o cualquier rol con una sola perspectiva) no ve el switcher.
  if (allowed.length <= 1) {
    return null
  }

  function cycle() {
    const next =
      allowed[(allowed.indexOf(current) + 1) % allowed.length] ?? current
    startTransition(async () => {
      await setPerspective(next)
      router.refresh()
    })
  }

  return (
    <button
      type="button"
      onClick={cycle}
      disabled={pending}
      aria-label={`Cambiar perspectiva (actual: ${labels[current]})`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      className={cn(
        'mb-6 flex w-full items-center justify-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-xs font-medium text-(--color-ink-soft) transition-colors hover:text-(--color-ink)',
        collapsed && 'px-0',
        pending && 'opacity-60',
      )}
    >
      <RefreshCw
        size={14}
        className={cn('shrink-0', pending && 'animate-spin')}
      />
      {!collapsed && <span className="truncate">{labels[current]}</span>}
    </button>
  )
}
