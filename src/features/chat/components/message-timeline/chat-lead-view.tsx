'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { LeadQuickDrawer } from '@/features/leads/components/lead-quick-drawer'
import {
  fetchLeadFull,
  fetchLeadTags,
} from '@/features/leads/queries/lead-detail.client'
import type { LeadSafe, LeadTag, UserRole } from '@/types/database'

/**
 * Un lead referenciado en el chat. Monta `LeadQuickDrawer` tal cual
 * (cascarón + botón "Ver página completa" incluidos) — mismo criterio que
 * `ChatVehicleView`/`LogisticsLeadView`. A diferencia de
 * `LogisticsLeadView` (que recibe el lead ya cargado por su maestro), acá se
 * trae por id: no hay ningún padre en el chat que ya lo tenga.
 *
 * Si `fetchLeadFull` no devuelve nada, NO es un caso especial a manejar acá:
 * es exactamente lo esperado cuando quien mira no tiene su propio acceso al
 * lead (RLS de `leads_safe`, sin ningún bypass derivado del chat — ver
 * 20260905040000). El drawer simplemente no se abre.
 */
export function ChatLeadView({
  leadId,
  currentProfileId,
  currentProfileRole,
  onClose,
}: {
  leadId: string
  currentProfileId: string
  currentProfileRole: UserRole
  onClose: () => void
}) {
  const [lead, setLead] = useState<LeadSafe | null>(null)
  const [tags, setTags] = useState<LeadTag[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let canceled = false
    Promise.all([fetchLeadFull(leadId), fetchLeadTags()]).then(([l, t]) => {
      if (!canceled) {
        setLead(l)
        setTags(t)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [leadId])

  if (!loaded) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  const isAdmin =
    currentProfileRole === 'admin' || currentProfileRole === 'owner'

  return (
    <LeadQuickDrawer
      lead={lead}
      tags={tags}
      creatorName={undefined}
      isAdmin={isAdmin}
      currentProfileId={currentProfileId}
      onClose={onClose}
    />
  )
}
