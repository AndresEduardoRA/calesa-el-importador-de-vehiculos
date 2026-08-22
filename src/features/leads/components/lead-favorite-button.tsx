'use client'

import { useEffect, useState, useTransition } from 'react'
import { Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { toggleLeadFavorite } from '@/features/leads/actions'
import { fetchLeadFavoriteStatus } from '@/features/leads/queries/lead-favorites.client'
import { cn } from '@/lib/utils'

/**
 * Estrella de «favorito mío» de un lead. El favorito es privado: lo que muestra
 * es el estado del usuario actual, no el del lead.
 *
 * `initialFavorite` es opcional a propósito. Quien ya lo tiene lo pasa (la
 * página de detalle, que lo carga en su `Promise.all`) y el botón pinta bien
 * desde el primer fotograma. Quien no —el drawer rápido, que se abre tanto
 * desde el listado como desde el tablero de oportunidades— lo omite y el botón
 * se autoabastece, igual que `ResumenTab` hace con los teléfonos. Eso evita
 * arrastrar el estado de favorito por los lotes del listado y su acumulador.
 *
 * Es optimista y **no** refresca la ruta: ver la nota de `toggleLeadFavorite`.
 */
export function LeadFavoriteButton({
  leadId,
  initialFavorite,
  className,
}: {
  leadId: string
  initialFavorite?: boolean | undefined
  className?: string | undefined
}) {
  // `undefined` = todavía no se sabe; el botón va deshabilitado hasta saberlo.
  const [isFav, setIsFav] = useState<boolean | undefined>(initialFavorite)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (initialFavorite !== undefined) {
      return
    }
    let canceled = false
    void fetchLeadFavoriteStatus(leadId).then((res) => {
      if (!canceled) {
        setIsFav(res)
      }
    })
    return () => {
      canceled = true
    }
  }, [leadId, initialFavorite])

  const loading = isFav === undefined || pending

  const onClick = () => {
    if (isFav === undefined) {
      return
    }
    const previous = isFav
    setIsFav(!previous)
    startTransition(async () => {
      const res = await toggleLeadFavorite(leadId)
      if (res.error) {
        setIsFav(previous)
        toast.error(res.error)
        return
      }
      // El servidor manda: si otra pestaña ya lo había cambiado, el optimista
      // se corrige acá en vez de quedar desincronizado hasta el próximo render.
      setIsFav(res.favorited ?? !previous)
    })
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-pressed={isFav === true}
      title={isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
      className={cn(
        'btn btn-icon',
        isFav && 'text-(--color-copper)',
        className,
      )}
    >
      {isFav === undefined || pending ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
      )}
      <span className="sr-only">
        {isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
      </span>
    </button>
  )
}
