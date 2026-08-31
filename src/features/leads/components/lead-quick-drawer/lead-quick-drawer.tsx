'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import { LeadStrikethroughButton } from '@/features/leads/components/lead-strikethrough-button'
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
      side="right"
      size="md"
      footer={
        lead && (
          <div className="flex flex-col gap-2">
            {/* `key` para que al saltar de un lead a otro sin cerrar el
            drawer los botones se remonten y vuelvan a leer el estado, en vez
            de mostrar el del lead anterior mientras llega la respuesta.
            `is_favorite_by_me`/`is_struck_by_me` ya viajan en `lead` (vía
            `leads_safe`), así que no hace falta el self-fetch que estos
            botones siguen soportando para otros llamadores. */}
            <div key={lead.id} className="flex items-center gap-1">
              <LeadFavoriteButton
                leadId={lead.id}
                initialFavorite={lead.is_favorite_by_me}
              />
              <LeadStrikethroughButton
                leadId={lead.id}
                initialStruck={lead.is_struck_by_me}
              />
            </div>
            <Link
              href={`/leads/${lead.id}`}
              {...(onNavigateFull ? { onClick: onNavigateFull } : {})}
              className="btn btn-copper w-full justify-center gap-2"
            >
              <ExternalLink size={14} /> Ver página completa
            </Link>
          </div>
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
