'use client'

import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUrlState } from '@/hooks/use-url-state'

/**
 * Toggle de `?info=` en el header de `MessageTimeline`. `useUrlState` en vez
 * de un `useState` local: es `shallow: true` (no repite el fetch de
 * servidor al togglear, los datos del panel ya vinieron con la página) y
 * sigue el patrón general del repo para "ítem abierto en la URL" — a
 * diferencia del widget flotante, que usa estado local porque su
 * conversación activa "no le pertenece" a la URL de `/chat`.
 */
export function ConversationInfoButton({ className }: { className?: string }) {
  const [info, setInfo] = useUrlState('info')
  const open = info != null

  return (
    <button
      type="button"
      onClick={() => setInfo(open ? null : '1')}
      aria-label="Información del chat"
      aria-pressed={open}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
        open
          ? 'bg-copper-soft text-(--color-copper-dark)'
          : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)',
        className,
      )}
    >
      <Info size={16} />
    </button>
  )
}
