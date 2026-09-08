'use client'

import { useEffect, useState } from 'react'
import { LeadQuickDrawerBody } from '@/features/leads/components/lead-quick-drawer'
import { fetchLeadTags } from '@/features/leads/queries/lead-detail.client'
import type { LeadSafe, LeadTag } from '@/types/database'

/**
 * El cliente del vehículo, dentro del drawer de logística. Monta
 * `LeadQuickDrawerBody` tal cual — sin extenderlo — porque el cuerpo ya viene
 * separado de su cascarón `Drawer` justamente para esto.
 *
 * Es además la única vía por la que este drawer alcanza cotizaciones que no son
 * de importación USA: `logistics_vehicles` proyecta `vehicles`, y las
 * cotizaciones China/Oficina se ligan por `catalog_vehicle_id` /
 * `office_vehicle_id`, nunca por `vehicle_id`. La tab Cotizaciones de este
 * cuerpo filtra por `lead_id` y sin filtro de origen, así que ahí sí aparecen
 * los tres.
 *
 * El lead llega por prop porque el maestro ya lo trajo para poner su nombre en
 * la tarjeta; acá solo faltan las etiquetas (catálogo global, no por lead).
 */
export function LogisticsLeadView({
  lead,
  isAdmin,
  currentProfileId,
  onCloseDrawer,
  tabParam,
}: {
  lead: LeadSafe
  isAdmin: boolean
  currentProfileId: string
  onCloseDrawer: () => void
  tabParam?: string | undefined
}) {
  const [tags, setTags] = useState<LeadTag[]>([])

  useEffect(() => {
    let canceled = false
    fetchLeadTags().then((t) => {
      if (!canceled) {
        setTags(t)
      }
    })
    return () => {
      canceled = true
    }
  }, [])

  return (
    <LeadQuickDrawerBody
      lead={lead}
      tags={tags}
      creatorName={undefined}
      isAdmin={isAdmin}
      currentProfileId={currentProfileId}
      onClose={onCloseDrawer}
      {...(tabParam ? { tabParam } : {})}
    />
  )
}
