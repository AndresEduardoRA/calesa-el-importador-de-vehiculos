'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Radio } from 'lucide-react'
import { useLive } from '@/features/live/components/live-provider'
import { setLiveMode } from '@/lib/layout/live-actions'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'
import { cn } from '@/lib/utils'

// Toggle ON/OFF del Modo Live. Cualquier rol. Patrón cookie + router.refresh():
// el estado vive en LiveProvider, así que este componente es sólo un control y
// puede vivir dentro del menú de perfil sin perder nada al desmontarse.
export function LiveToggle({ onToggled }: { onToggled?: () => void }) {
  const live = useLive()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function toggle() {
    const next = !live
    // El cronómetro del badge "EN VIVO" arranca/para acá, no en el mount del
    // marco — así "salir y volver a entrar reinicia" es determinístico.
    useLiveCameraStore.getState().setStreamStartedAt(next ? Date.now() : null)
    startTransition(async () => {
      await setLiveMode(next)
      router.refresh()
      onToggled?.()
    })
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-label={live ? 'Desactivar modo live' : 'Activar modo live'}
      aria-pressed={live}
      className={cn(
        'flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm transition-colors hover:bg-(--color-surface-2)',
        pending && 'opacity-60',
      )}
    >
      {pending ? (
        <Loader2 size={15} className="shrink-0 animate-spin" />
      ) : (
        <Radio
          size={15}
          className={cn(
            'shrink-0',
            live && 'animate-pulse text-(--color-copper)',
          )}
        />
      )}
      <span className="flex-1">Modo live</span>
      <span
        className={cn(
          'shrink-0 text-xs',
          live
            ? 'font-medium text-(--color-copper)'
            : 'text-(--color-ink-faint)',
        )}
      >
        {live ? 'Activo' : 'Inactivo'}
      </span>
    </button>
  )
}
