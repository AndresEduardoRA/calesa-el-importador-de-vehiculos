'use client'

import { cn } from '@/lib/utils'

export function Pill({
  selected,
  onClick,
  children,
  activeStyle,
  disabled,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
  activeStyle: React.CSSProperties
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? 'border-transparent text-white'
          : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)',
      )}
      style={selected ? activeStyle : undefined}
    >
      {children}
    </button>
  )
}
