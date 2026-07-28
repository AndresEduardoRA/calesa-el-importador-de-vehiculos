'use client'

import { Drawer } from '@/components/ui/drawer'
import type { EventRow } from '@/types/database'
import type { ActionResult } from '@/features/agenda/types'
import { EventQuickDrawerBody } from './event-quick-drawer-body'

/** Drawer lateral con el detalle de un evento y sus acciones. */
export function EventQuickDrawer({
  event,
  onClose,
  onStatus,
}: {
  event: EventRow | null
  onClose: () => void
  onStatus: (
    id: string,
    status: 'pending' | 'completed' | 'cancelled',
  ) => Promise<ActionResult>
}) {
  return (
    <Drawer
      open={event !== null}
      onClose={onClose}
      title={event?.title ?? 'Evento'}
      side="right"
      size="md"
    >
      {event && <EventQuickDrawerBody event={event} onStatus={onStatus} />}
    </Drawer>
  )
}
