'use client'

import { FileText, Info, MessageSquare } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { LeadSafe, LeadTag } from '@/types/database'
import { ResumenTab } from './resumen-tab'
import { SeguimientosTab } from './seguimientos-tab'
import { CotizacionesTab } from './cotizaciones-tab'

/**
 * Cuerpo del detalle de lead (tabs), sin el cascarón `Drawer`. Lo usa
 * `LeadQuickDrawer` (desktop) y el cotizador en mobile (maestro-detalle, para
 * no anidar drawers).
 */
export function LeadQuickDrawerBody({
  lead,
  tags,
  creatorName,
  isAdmin,
  currentProfileId,
  tabParam,
}: {
  lead: LeadSafe
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  /**
   * Ningún enlace del cuerpo lo usa: un enlace que navega no cierra el drawer escribiendo la URL (ver
   * `CotizacionesTab`). Se conserva en el tipo porque los llamadores (el listado, logística, el cotizador) lo pasan
   * y quitarlo arrastra a cada uno.
   */
  onClose?: () => void
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
}) {
  // Mismo predicado que can_write_lead() en la base — creador o asesor con
  // acceso vigente (`phone_visible` en `leads_safe` ya es ese chequeo,
  // correlacionado a auth.uid()). No isAdmin: desde
  // 20260905000000_lead_write_scope.sql el rol no da bypass de escritura.
  const canWriteLead =
    lead.phone_visible || lead.created_by === currentProfileId

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: (
        <ResumenTab
          lead={lead}
          tags={tags}
          creatorName={creatorName}
          isAdmin={isAdmin}
          currentProfileId={currentProfileId}
          canWriteLead={canWriteLead}
        />
      ),
    },
    {
      key: 'seguimientos',
      label: 'Seguimientos',
      showLabel: false,
      icon: <MessageSquare size={14} />,
      content: (
        <SeguimientosTab
          leadId={lead.id}
          currentProfileId={currentProfileId}
          canWriteLead={canWriteLead}
        />
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      showLabel: false,
      icon: <FileText size={14} />,
      content: <CotizacionesTab lead={lead} />,
    },
  ]

  return (
    <DetailTabs
      key={lead.id}
      tabs={tabs}
      ariaLabel="Detalle del lead"
      {...(tabParam ? { urlParam: tabParam } : {})}
    />
  )
}
