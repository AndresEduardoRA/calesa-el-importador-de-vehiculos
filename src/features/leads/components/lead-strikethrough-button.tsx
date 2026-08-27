'use client'

import { useState, useTransition } from 'react'
import { Strikethrough } from 'lucide-react'
import { toast } from 'sonner'
import { toggleLeadStrikethrough } from '@/features/leads/actions'
import { cn } from '@/lib/utils'

/**
 * Tachado de «mío» de un lead. Privado, exactamente como `LeadFavoriteButton`,
 * pero sin rama de self-fetch: `is_struck_by_me` viaja siempre en `LeadSafe`
 * (vía `leads_safe`), así que todo llamador ya lo tiene en mano. No es
 * mutuamente excluyente con el favorito.
 *
 * Es optimista y **no** refresca la ruta: misma nota que `toggleLeadFavorite`.
 * `onToggled` se dispara **después** de que el servidor confirma —no desde el
 * flip optimista— para que quien la use pueda reordenar/filtrar su estado
 * local sin adelantarse a un toggle que puede fallar.
 */
export function LeadStrikethroughButton({
  leadId,
  initialStruck,
  onToggled,
  className,
}: {
  leadId: string
  initialStruck: boolean
  onToggled?: ((struck: boolean) => void) | undefined
  className?: string | undefined
}) {
  const [struck, setStruck] = useState(initialStruck)
  const [pending, startTransition] = useTransition()

  const onClick = () => {
    const previous = struck
    setStruck(!previous)
    startTransition(async () => {
      const res = await toggleLeadStrikethrough(leadId)
      if (res.error) {
        setStruck(previous)
        toast.error(res.error)
        return
      }
      const resolved = res.struck ?? !previous
      setStruck(resolved)
      onToggled?.(resolved)
    })
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-pressed={struck}
      title={struck ? 'Reactivar' : 'Tachar'}
      className={cn('btn btn-icon', struck && 'text-(--color-rust)', className)}
    >
      <Strikethrough size={15} />
      <span className="sr-only">{struck ? 'Reactivar' : 'Tachar'}</span>
    </button>
  )
}
