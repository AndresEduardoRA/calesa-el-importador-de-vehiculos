'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { LeadTypeBadge } from '@/components/ui/ui'
import { updateLeadType } from '@/features/leads/actions'
import { TYPE_OPTIONS } from '@/features/leads/components/lead-form/types'
import { cn } from '@/lib/utils'
import type { LeadType } from '@/types/database'

/**
 * Cambia la etapa del lead desde la card del listado. Mismo patrón que
 * `LeadStrikethroughButton`/`LeadFavoriteButton`: optimista en su propio
 * estado, revierte + `toast.error` si el servidor rechaza el cambio.
 * `onChanged` se dispara **después** de que el servidor confirma — igual que
 * `onToggled`/`onFollowUpAdded` — así que `patchLead` (en `leads-list.tsx`)
 * nunca ve un cambio que después haya que revertir.
 */
export function LeadStageButton({
  leadId,
  initialType,
  onChanged,
  className,
}: {
  leadId: string
  initialType: LeadType
  onChanged?: ((type: LeadType) => void) | undefined
  className?: string | undefined
}) {
  const [type, setType] = useState(initialType)
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const options = TYPE_OPTIONS.filter((o) => o.value !== type)

  function select(next: LeadType) {
    if (pending) {
      return
    }
    const previous = type
    setType(next)
    startTransition(async () => {
      const res = await updateLeadType(leadId, next)
      if (res.error) {
        setType(previous)
        toast.error(res.error)
        return
      }
      setOpen(false)
      onChanged?.(next)
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={cn('btn btn-ghost min-h-11 text-[13px]', className)}
      >
        Cambiar etapa
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Cambiar etapa">
        <div className="mb-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
          <span>Etapa actual:</span>
          <LeadTypeBadge type={type} />
        </div>
        <SegmentedControl
          options={options}
          value={type}
          onChange={(v) => select(v as LeadType)}
          disabled={pending}
          ariaLabel="Nueva etapa del lead"
        />
      </Modal>
    </>
  )
}
