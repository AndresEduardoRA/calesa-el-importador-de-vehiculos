'use client'

import { AlertCircle, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { STEPS, type Step, type StepStatus } from './types'

export function StepTabs({
  current,
  onSelect,
  status,
}: {
  current: Step
  onSelect: (s: Step) => void
  status: (s: Step) => StepStatus
}) {
  return (
    <div
      role="tablist"
      aria-label="Pasos del formulario"
      className="flex gap-2"
    >
      {STEPS.map((s) => {
        const isCurrent = s.id === current
        const st = status(s.id)
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            onClick={() => onSelect(s.id)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
              isCurrent
                ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)'
                : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)',
            )}
          >
            <StepBadge index={s.id} status={st} current={isCurrent} />
            {s.label}
          </button>
        )
      })}
    </div>
  )
}

function StepBadge({
  index,
  status,
  current,
}: {
  index: number
  status: StepStatus
  current: boolean
}) {
  if (status === 'error') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--color-rust) text-white">
        <AlertCircle size={12} />
      </span>
    )
  }
  if (status === 'ok' || status === 'dirty') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--color-pine) text-white">
        <Check size={12} />
      </span>
    )
  }
  return (
    <span
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs',
        current
          ? 'border-(--color-copper) text-(--color-copper)'
          : 'border-(--color-line-strong) text-(--color-ink-faint)',
      )}
    >
      {index}
    </span>
  )
}
