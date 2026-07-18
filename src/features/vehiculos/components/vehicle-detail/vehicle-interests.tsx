'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2, Trash2, Heart } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import type { LeadSafe, VehicleInterest } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

export function VehicleInterests({
  interests,
  leads,
  onAdd,
  onRemove,
}: {
  interests: VehicleInterest[]
  leads: LeadSafe[]
  onAdd: (leadId: string, note: string | null) => Promise<ActionResult>
  onRemove: (interestId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selectedLead, setSelectedLead] = useState('')
  const [note, setNote] = useState('')

  const leadsById = new Map(leads.map((l) => [l.id, l.full_name]))
  const activeLeadIds = new Set(interests.map((i) => i.lead_id))
  const candidates = leads.filter((l) => !activeLeadIds.has(l.id))

  function closeAdding() {
    setAdding(false)
    setSelectedLead('')
    setNote('')
  }

  async function handleAdd() {
    if (!selectedLead) {
      return
    }
    setBusy(true)
    const res = await onAdd(selectedLead, note || null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Interés registrado')
    closeAdding()
    router.refresh()
  }

  async function handleRemove(id: string) {
    setBusy(true)
    const res = await onRemove(id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Interés eliminado')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Heart size={15} className="text-(--color-copper)" />
        <span className="font-semibold text-sm">Interesados</span>
        {interests.length > 0 && (
          <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
            {interests.length}
          </span>
        )}
      </div>

      {interests.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          Sin interesados registrados.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {interests.map((i) => (
            <li
              key={i.id}
              className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium">
                  {leadsById.get(i.lead_id) ?? 'Lead'}
                </span>
                {i.note && (
                  <span className="ml-2 text-xs text-(--color-ink-faint)">
                    {i.note}
                  </span>
                )}
              </div>
              <button
                onClick={() => handleRemove(i.id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
                title="Quitar interés"
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setAdding(true)}
        className="btn btn-ghost btn-sm"
      >
        <Plus size={13} /> Agregar interesado
      </button>

      <Modal
        open={adding}
        onClose={closeAdding}
        title="Agregar interesado"
        size="sm"
      >
        <div className="space-y-3">
          <Field label="Lead">
            <select
              className="select"
              value={selectedLead}
              onChange={(e) => setSelectedLead(e.target.value)}
              autoFocus
            >
              <option value="">Seleccionar…</option>
              {candidates.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nota (opcional)">
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="¿Por qué está interesado?"
            />
          </Field>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={handleAdd}
              disabled={busy || !selectedLead}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Agregar
            </button>
            <button
              type="button"
              onClick={closeAdding}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
