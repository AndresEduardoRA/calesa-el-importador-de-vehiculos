'use client'

import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/components/layout/theme-provider'

/**
 * Selector Claro/Oscuro de 2 estados explícitos (a diferencia de
 * `ThemeToggle`, que es un solo botón que alterna con un click). Mismo
 * `useTheme()`/`ThemeProvider` — es infraestructura del tema, no algo
 * específico de `/perfil`, por eso vive junto a `theme-toggle.tsx`.
 */
export function ThemeSegmented() {
  const { dark, setDark } = useTheme()

  const options: {
    key: 'light' | 'dark'
    label: string
    icon: React.ReactNode
    active: boolean
  }[] = [
    { key: 'light', label: 'Claro', icon: <Sun size={13} />, active: !dark },
    { key: 'dark', label: 'Oscuro', icon: <Moon size={13} />, active: dark },
  ]

  return (
    <div className="inline-flex gap-1 rounded-[10px] border border-(--color-line) bg-(--color-surface) p-1">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => setDark(o.key === 'dark')}
          aria-pressed={o.active}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors',
            o.active
              ? 'bg-(--color-copper-soft) text-(--color-copper-dark)'
              : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}
