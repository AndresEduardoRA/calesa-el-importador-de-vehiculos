'use client'

import { cn } from '@/lib/utils'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/components/layout/theme-provider'

/**
 * Botón redondo de tema (login, landing, not-found, editor de share). Es sólo un
 * control: lee y escribe el estado del ThemeProvider, no lo posee. En el topbar
 * el tema se opera desde el menú de perfil.
 */
export function ThemeToggle() {
  const { dark, toggle } = useTheme()

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      aria-pressed={dark}
      className={cn(
        'inline-flex items-center justify-center gap-2 w-11 h-11 rounded-full border px-3 py-2 text-sm font-medium transition-colors duration-200',
        dark
          ? 'border-brand-600 bg-brand-500 text-white'
          : 'border-(--color-line-strong) bg-(--color-surface) text-foreground',
      )}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
