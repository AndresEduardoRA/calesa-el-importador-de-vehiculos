'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Clock,
  FileText,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Users,
} from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { Switch } from '@/components/ui/switch'
import { fmtDateTime, followUpTypeLabel } from '@/lib/utils'
import type { VehicleFollowUp } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import {
  AddVehicleFollowUp,
  EditVehicleFollowUpButton,
} from '@/features/vehiculos/components/vehicle-detail'
import {
  addVehicleFollowUp,
  updateVehicleFollowUp,
  setVehicleFollowUpClientVisible,
} from '@/features/vehiculos/actions/actions'
import {
  fetchVehicleFollowUps,
  VEHICLE_FOLLOW_UPS_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicle-follow-ups.client'

const FOLLOW_UP_ICON: Record<string, React.ReactNode> = {
  call: <Phone size={13} />,
  whatsapp: <MessageSquare size={13} />,
  email: <Mail size={13} />,
  meeting: <Users size={13} />,
  visit: <MapPin size={13} />,
  note: <FileText size={13} />,
  other: <Clock size={13} />,
}

export function SeguimientosTab({ vehicleId }: { vehicleId: string }) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{
    items: VehicleFollowUp[]
    total: number
  }>({ items: [], total: 0 })

  const load = useCallback(
    (p: number, query: string) => {
      fetchVehicleFollowUps({ vehicleId, page: p, q: query }).then((res) => {
        setResult(res)
        setLoaded(true)
      })
    },
    [vehicleId],
  )

  useEffect(() => {
    load(page, q)
  }, [load, page, q])

  async function handleAdd(fd: FormData): Promise<ActionResult> {
    const res = await addVehicleFollowUp(vehicleId, fd)
    if (!res.error) {
      setPage(1)
      load(1, q)
    }
    return res
  }

  async function handleToggleClientVisible(fu: VehicleFollowUp) {
    const res = await setVehicleFollowUpClientVisible(
      vehicleId,
      fu.id,
      !fu.is_client_visible,
    )
    if (res.error) {
      toast.error(res.error)
      return
    }
    load(page, q)
  }

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / VEHICLE_FOLLOW_UPS_PAGE_SIZE),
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
        <AddVehicleFollowUp action={handleAdd} />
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
          Sin notas registradas.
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
                  {fmtDateTime(fu.happened_at)}
                </span>
                <Switch
                  checked={fu.is_client_visible}
                  onChange={() => handleToggleClientVisible(fu)}
                  ariaLabel="Visible para el cliente"
                  size="sm"
                />
                <EditVehicleFollowUpButton
                  followUp={fu}
                  onUpdate={async (fd) => {
                    const res = await updateVehicleFollowUp(
                      vehicleId,
                      fu.id,
                      fd,
                    )
                    if (!res.error) {
                      load(page, q)
                    }
                    return res
                  }}
                />
              </div>
              {fu.summary && (
                <p className="mt-1.5 text-sm leading-snug">{fu.summary}</p>
              )}
              {fu.detail && (
                <p className="mt-1 text-sm text-(--color-ink-faint)">
                  {fu.detail}
                </p>
              )}
              {fu.is_reminder && fu.reminder_at && (
                <p className="mt-2 text-xs text-(--color-copper)">
                  ⏰ Recordatorio: {fmtDateTime(fu.reminder_at)}
                </p>
              )}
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
