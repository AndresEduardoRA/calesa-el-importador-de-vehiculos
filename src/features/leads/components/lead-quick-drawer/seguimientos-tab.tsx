'use client'

import { useCallback, useEffect, useState } from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { relativeTime, followUpTypeLabel } from '@/lib/utils'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'
import {
  AddFollowUp,
  EditFollowUpButton,
  FollowUpDetail,
} from '@/features/leads/components/lead-detail'
import { addFollowUp, updateFollowUp } from '@/features/leads/actions'
import {
  fetchLeadFollowUps,
  LEAD_FOLLOW_UPS_PAGE_SIZE,
} from '@/features/leads/queries/lead-follow-ups.client'
import type { ActionResult } from '@/features/leads/types'
import type { FollowUp } from '@/types/database'

export function SeguimientosTab({
  leadId,
  currentProfileId,
  canWriteLead,
}: {
  leadId: string
  currentProfileId: string
  /** `can_write_lead()`: gatea alta de seguimiento. Editar el de OTRO
   * asesor requeriría `is_lead_owner()` (acceso `owner`), que este drawer
   * compacto no trae precargado por lead — se deja sin ese caso (ya era así:
   * "aquí NO se evalúa isAdvisorOwner, a diferencia del detalle"), pero ya
   * no se ofrece el bypass de rol que existía antes. */
  canWriteLead: boolean
}) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{ items: FollowUp[]; total: number }>({
    items: [],
    total: 0,
  })

  const load = useCallback(
    (p: number, query: string) => {
      fetchLeadFollowUps({ leadId, page: p, q: query }).then((res) => {
        setResult(res)
        setLoaded(true)
      })
    },
    [leadId],
  )

  useEffect(() => {
    load(page, q)
  }, [load, page, q])

  async function handleAdd(fd: FormData): Promise<ActionResult> {
    const res = await addFollowUp(leadId, fd)
    if (!res.error) {
      setPage(1)
      load(1, q)
    }
    return res
  }

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / LEAD_FOLLOW_UPS_PAGE_SIZE),
  )

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ListSearch
            value={q}
            onChange={(next) => {
              setPage(1)
              setQ(next)
            }}
            placeholder="Buscar por resumen…"
          />
        </div>
        {canWriteLead && <AddFollowUp action={handleAdd} />}
      </div>

      {!loaded ? (
        <div className="flex justify-center py-6">
          <Loader2
            size={18}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : result.items.length === 0 ? (
        <p className="py-4 text-center text-sm italic text-(--color-ink-faint)">
          Sin seguimientos registrados.
        </p>
      ) : (
        <div className="space-y-2">
          {result.items.map((fu) => (
            <div
              key={fu.id}
              className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
            >
              <div className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
                {FOLLOW_UP_ICON[fu.type] ?? <Clock size={13} />}
                <span className="font-medium">
                  {followUpTypeLabel[fu.type]}
                </span>
                <span className="ml-auto text-(--color-ink-faint)">
                  {relativeTime(fu.happened_at)}
                </span>
                {currentProfileId === fu.advisor_id && (
                  <EditFollowUpButton
                    followUp={fu}
                    onUpdate={async (fd) => {
                      const res = await updateFollowUp(leadId, fu.id, fd)
                      if (!res.error) {
                        load(page, q)
                      }
                      return res
                    }}
                  />
                )}
              </div>
              {fu.summary && (
                <p className="mt-1.5 text-sm leading-snug">{fu.summary}</p>
              )}
              <FollowUpDetail
                detail={fu.detail}
                format={fu.detail_format}
                className="mt-1 text-sm text-(--color-ink-soft)"
              />
            </div>
          ))}
        </div>
      )}

      <SimplePagination
        page={page}
        totalPages={totalPages}
        onChange={setPage}
      />
    </div>
  )
}
