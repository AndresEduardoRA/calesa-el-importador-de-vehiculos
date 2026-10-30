'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption {
  value: string
  label: React.ReactNode
  /** Opción visible pero no elegible; `title` dice por qué. */
  disabled?: boolean
  title?: string
}

/**
 * Control segmentado (single-select entre pocas opciones). Reutilizable en dos
 * modos:
 *
 * - **Controlado** (`value` + `onChange`): el padre es dueño del estado
 *   (formularios con estado en un hook, ej. leads).
 * - **No controlado + FormData** (`name` + `defaultValue`): mantiene el estado
 *   internamente y emite un `<input type="hidden" name>` sincronizado, para que
 *   `new FormData(form)` capture el valor igual que un `<select>` (ej. vehículos).
 */
export interface SegmentedControlProps {
  options: readonly SegmentedOption[]
  value?: string
  onChange?: (value: string) => void
  name?: string
  defaultValue?: string
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
  ariaLabel?: string
  /**
   * Valor que, aunque sea el actual, no se pinta como activo (ej. el "—" sin
   * elegir de un segmentado de 3 estados). Sin esto, todo `value === current`
   * se resalta — comportamiento por defecto sin cambios.
   */
  inactiveValue?: string
}

export function SegmentedControl({
  options,
  value,
  onChange,
  name,
  defaultValue,
  disabled = false,
  size = 'md',
  className,
  ariaLabel,
  inactiveValue,
}: SegmentedControlProps) {
  const isControlled = value !== undefined
  const [internal, setInternal] = useState(
    defaultValue ?? options[0]?.value ?? '',
  )
  const current = isControlled ? value : internal

  function select(v: string) {
    if (disabled) {
      return
    }
    if (!isControlled) {
      setInternal(v)
    }
    onChange?.(v)
  }

  return (
    <div
      role="radiogroup"
      {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
      className={cn(
        'inline-flex w-full! gap-1 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1 sm:w-auto',
        disabled && 'opacity-50',
        className,
      )}
    >
      {name && <input type="hidden" name={name} value={current} />}
      {options.map((o) => {
        const isInactiveCurrent =
          inactiveValue !== undefined && current === inactiveValue
        const active = !isInactiveCurrent && o.value === current
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled || o.disabled === true}
            {...(o.title ? { title: o.title } : {})}
            onClick={() => select(o.value)}
            className={cn(
              'flex flex-1! items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed sm:flex-none',
              size === 'sm'
                ? 'px-2.5 py-1 text-xs sm:px-3.5'
                : 'px-3 py-1.5 text-sm sm:px-4',
              active
                ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                : 'text-(--color-ink-soft) hover:text-(--color-ink)',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
