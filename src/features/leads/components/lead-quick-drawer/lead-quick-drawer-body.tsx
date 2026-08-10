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
  onClose,
  tabParam,
}: {
  lead: LeadSafe
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  onClose: () => void
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
}) {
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
          isAdmin={isAdmin}
          currentProfileId={currentProfileId}
        />
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      showLabel: false,
      icon: <FileText size={14} />,
      content: <CotizacionesTab lead={lead} onClose={onClose} />,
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
