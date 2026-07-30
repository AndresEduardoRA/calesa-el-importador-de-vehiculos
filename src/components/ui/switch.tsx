'use client'

import { cn } from '@/lib/utils'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Texto a la derecha del control; hace de nombre accesible y es clicable. */
  label?: string
  /** Línea secundaria bajo el label (solo si hay label). */
  hint?: string
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
  /** Nombre accesible cuando no hay `label` visible. */
  ariaLabel?: string
}

const TRACK: Record<'sm' | 'md', string> = {
  sm: 'h-5 w-9',
  md: 'h-6 w-11',
}
const KNOB: Record<'sm' | 'md', string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4.5 w-4.5',
}
const KNOB_ON: Record<'sm' | 'md', string> = {
  sm: 'translate-x-4',
  md: 'translate-x-5',
}

/**
 * Toggle on/off controlado (`checked` + `onChange`), alternativa al checkbox
 * nativo cuando el estado es un interruptor y no una casilla de formulario.
 * Genérico: no emite `input` oculto — el dueño del estado decide cómo enviarlo.
 */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
  size = 'md',
  className,
  ariaLabel,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ? undefined : ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'group inline-flex items-center gap-2.5 text-left',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'relative shrink-0 rounded-full border transition-colors',
          TRACK[size],
          checked
            ? 'border-(--color-copper) bg-(--color-copper)'
            : 'border-(--color-line-strong) bg-(--color-surface-2)',
        )}
      >
        <span
          className={cn(
            'absolute top-1/2 left-0.5 -translate-y-1/2 rounded-full bg-white shadow transition-transform',
            KNOB[size],
            checked ? KNOB_ON[size] : 'translate-x-0',
            !checked && 'bg-(--color-ink-faint)',
          )}
        />
      </span>
      {label && (
        <span className="min-w-0">
          <span className="block text-sm">{label}</span>
          {hint && (
            <span className="block text-xs text-(--color-ink-faint)">
              {hint}
            </span>
          )}
        </span>
      )}
    </button>
  )
}
