'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { ColorPicker, TAG_PRESET_COLORS } from '@/components/ui/color-picker'
import type { PipelineStage } from '@/types/database'
import { StageInput } from '@/features/oportunidades/actions/pipeline-actions'

type ActionResult = { ok?: boolean; error?: string }

export function StageForm({
  initial,
  maxOrder,
  onSubmit,
  onCancel,
}: {
  initial?: PipelineStage
  maxOrder: number
  onSubmit: (data: StageInput) => Promise<ActionResult>
  onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? TAG_PRESET_COLORS[0]!)
  const [isInitial, setIsInitial] = useState(initial?.is_initial ?? false)
  const [isWon, setIsWon] = useState(initial?.is_won ?? false)
  const [isLost, setIsLost] = useState(initial?.is_lost ?? false)
  const [order, setOrder] = useState(initial?.sort_order ?? maxOrder + 10)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      return
    }
    setSaving(true)
    const res = await onSubmit({
      name: name.trim(),
      color,
      is_initial: isInitial,
      is_won: isWon,
      is_lost: isLost,
      sort_order: order,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    onCancel()
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
    >
      <Field label="Nombre">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej. Propuesta enviada"
          autoFocus
          required
        />
      </Field>

      <div>
        <p className="label mb-1.5">Color</p>
        <ColorPicker value={color} onChange={setColor} />
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <Field label="Orden">
          <input
            type="number"
            className="input w-20"
            value={order}
            onChange={(e) => setOrder(Number(e.target.value))}
            min={0}
          />
        </Field>
        <div className="flex gap-4 pt-5 text-sm">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isInitial}
              onChange={(e) => setIsInitial(e.target.checked)}
              className="rounded"
            />
            Inicial
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isWon}
              onChange={(e) => {
                setIsWon(e.target.checked)
                if (e.target.checked) {
                  setIsLost(false)
                }
              }}
              className="rounded"
            />
            Ganada
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={isLost}
              onChange={(e) => {
                setIsLost(e.target.checked)
                if (e.target.checked) {
                  setIsWon(false)
                }
              }}
              className="rounded"
            />
            Perdida
          </label>
        </div>
      </div>

      <div className="flex gap-2 border-t border-(--color-line) pt-2">
        <button
          type="submit"
          disabled={saving}
          className="btn btn-copper btn-sm"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? 'Guardar' : 'Crear etapa'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
