'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import type { LeadSafe, LeadTag } from '@/types/database'
import { LeadQuickDrawerBody } from './lead-quick-drawer-body'

/** Drawer lateral con el detalle del lead: Resumen · Seguimientos · Cotizaciones. */
export function LeadQuickDrawer({
  lead,
  tags,
  creatorName,
  isAdmin,
  currentProfileId,
  onClose,
  tabParam,
  onNavigateFull,
}: {
  lead: LeadSafe | null
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  /** Se dispara al navegar a la página completa, antes de salir del listado. */
  onNavigateFull?: (() => void) | undefined
}) {
  return (
    <Drawer
      open={lead !== null}
      onClose={onClose}
      title={lead?.full_name ?? 'Lead'}
      headerExtra={
        // `key` para que al saltar de un lead a otro sin cerrar el drawer el
        // botón se remonte y vuelva a leer el estado, en vez de mostrar el del
        // lead anterior mientras llega la respuesta.
        lead ? <LeadFavoriteButton key={lead.id} leadId={lead.id} /> : undefined
      }
      side="right"
      size="md"
      footer={
        lead && (
          <Link
            href={`/leads/${lead.id}`}
            {...(onNavigateFull ? { onClick: onNavigateFull } : {})}
            className="btn btn-copper w-full justify-center gap-2"
          >
            <ExternalLink size={14} /> Ver página completa
          </Link>
        )
      }
    >
      {lead && (
        <LeadQuickDrawerBody
          lead={lead}
          tags={tags}
          creatorName={creatorName}
          isAdmin={isAdmin}
          currentProfileId={currentProfileId}
          onClose={onClose}
          {...(tabParam ? { tabParam } : {})}
        />
      )}
    </Drawer>
  )
}
