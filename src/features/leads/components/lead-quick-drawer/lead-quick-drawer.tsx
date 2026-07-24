'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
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
}: {
  lead: LeadSafe | null
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  onClose: () => void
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
        <LeadQuickDrawerBody
          lead={lead}
          tags={tags}
          creatorName={creatorName}
          isAdmin={isAdmin}
          currentProfileId={currentProfileId}
          onClose={onClose}
        />
      )}
    </Drawer>
  )
}
