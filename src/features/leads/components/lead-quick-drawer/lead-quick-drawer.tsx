'use client'

import Link from 'next/link'
import { ExternalLink, FileText, Info, MessageSquare } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { LeadSafe, LeadTag } from '@/types/database'
import { ResumenTab } from './resumen-tab'
import { SeguimientosTab } from './seguimientos-tab'
import { CotizacionesTab } from './cotizaciones-tab'

/** Drawer lateral con el detalle del lead: Resumen · Seguimientos · Cotizaciones. */
export function LeadQuickDrawer({
  lead,
  tags,
  creatorName,
  isAdmin,
  currentProfileId,
  onClose,
}: {
  lead: LeadSafe | null
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  onClose: () => void
}) {
  const tabs: DetailTabItem[] = lead
    ? [
        {
          key: 'resumen',
          label: 'Resumen',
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
          icon: <FileText size={14} />,
          content: <CotizacionesTab lead={lead} onClose={onClose} />,
        },
      ]
    : []

  return (
    <Drawer
      open={lead !== null}
      onClose={onClose}
      title={lead?.full_name ?? 'Lead'}
      side="right"
      size="md"
      footer={
        lead && (
          <Link
            href={`/leads/${lead.id}`}
            onClick={onClose}
            className="btn btn-copper w-full justify-center gap-2"
          >
            <ExternalLink size={14} /> Ver página completa
          </Link>
        )
      }
    >
      {lead && (
        <DetailTabs key={lead.id} tabs={tabs} ariaLabel="Detalle del lead" />
      )}
    </Drawer>
  )
}
