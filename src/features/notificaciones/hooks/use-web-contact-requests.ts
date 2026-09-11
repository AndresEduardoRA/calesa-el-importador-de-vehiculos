'use client'

import { useEffect, useMemo, useState } from 'react'
import type { NotificationRow } from '@/types/database'
import {
  fetchWebContactRequests,
  type WebContactRequestSummary,
} from '../queries/web-contact-requests.client'

/**
 * Resuelve `web_contact_requests` para las notificaciones `web_contact_assigned`
 * de un lote ya acotado (últimas 15 de la campanita, o la página actual de
 * `/notificaciones`). `loaded` distingue "todavía cargando" de "ya no es mía"
 * (RLS: si la solicitud fue reasignada, el `SELECT` del asesor original
 * devuelve cero filas para ese id, no un error).
 */
export function useWebContactRequests(notifications: NotificationRow[]) {
  const [byId, setById] = useState<Record<string, WebContactRequestSummary>>({})
  const [fetchedKey, setFetchedKey] = useState<string | null>(null)

  const ids = useMemo(
    () =>
      notifications
        .filter(
          (n) =>
            n.type === 'web_contact_assigned' &&
            n.ref_table === 'web_contact_requests' &&
            n.ref_id != null,
        )
        .map((n) => n.ref_id as string),
    [notifications],
  )
  const idsKey = ids.slice().sort().join(',')
  const loaded = ids.length === 0 || fetchedKey === idsKey

  useEffect(() => {
    if (ids.length === 0) {
      return
    }
    let active = true
    fetchWebContactRequests(ids).then((rows) => {
      if (!active) {
        return
      }
      setById((prev) => {
        const next = { ...prev }
        for (const row of rows) {
          next[row.id] = row
        }
        return next
      })
      setFetchedKey(idsKey)
    })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  function patch(id: string, partial: Partial<WebContactRequestSummary>) {
    setById((prev) =>
      prev[id] ? { ...prev, [id]: { ...prev[id], ...partial } } : prev,
    )
  }

  async function refetchOne(id: string) {
    const [row] = await fetchWebContactRequests([id])
    if (row) {
      setById((prev) => ({ ...prev, [id]: row }))
    }
  }

  return { byId, loaded, patch, refetchOne }
}
