'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Search } from 'lucide-react'
import {
  perspectiveLabel,
  type PerspectiveOption,
} from '@/lib/layout/perspective-shared'
import { GlobalSearchPanel } from '@/features/buscador/components/global-search-panel'

/**
 * Trigger del buscador global: vive en el cluster derecho de `topbar-app.tsx`,
 * antes de `NotificationsBell`, con la misma clase visual (botón circular
 * `h-11 w-11`) para no competir por espacio a 375px.
 */
export function GlobalSearchLauncher({
  perspective,
  allowed,
  simulating,
}: {
  perspective: string
  allowed: PerspectiveOption[]
  simulating: boolean
}) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  // Cierra al cambiar de ruta — mismo patrón que el drawer móvil de
  // `topbar-app.tsx`: ajustar el estado durante el render en vez de un
  // efecto extra.
  const [prevPathname, setPrevPathname] = useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setOpen(false)
  }

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [])

  const label = perspectiveLabel(
    allowed.find((a) => a.key === perspective) ?? {
      key: perspective,
      name: perspective,
    },
  )

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buscar (Ctrl+K)"
        className="flex h-11 w-11 items-center justify-center rounded-full border border-(--color-line-strong) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:text-(--color-ink)"
      >
        <Search size={16} />
      </button>

      <GlobalSearchPanel
        open={open}
        onClose={() => setOpen(false)}
        simulating={simulating}
        perspectiveLabel={label}
      />
    </>
  )
}
