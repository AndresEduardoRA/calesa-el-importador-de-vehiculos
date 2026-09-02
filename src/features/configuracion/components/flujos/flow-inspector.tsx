'use client'

import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Loader2,
  MousePointerClick,
  Plus,
  X,
} from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { Field } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import type { UpdateStatePatch } from './flujos-screen'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

export function FlowInspector({
  selected,
  states,
  transitions,
  busy,
  error,
  onClear,
  onUpdate,
  onAddTransition,
  onRemoveTransition,
}: {
  selected: VehicleState | null
  states: VehicleState[]
  transitions: VehicleStateTransition[]
  busy: boolean
  error: string | null
  onClear: () => void
  onUpdate: (id: string, patch: UpdateStatePatch) => void
  onAddTransition: (fromId: string, toId: string) => void
  onRemoveTransition: (id: string) => void
}) {
  const [addingTarget, setAddingTarget] = useState('')

  if (!selected) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-(--color-line-strong) px-5 py-8 text-center">
        <MousePointerClick size={22} className="text-(--color-ink-faint)" />
        <p className="m-0 text-[13.5px] font-medium text-(--color-ink)">
          Elegí un estado
        </p>
        <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
          Clic en cualquier estado del lienzo para ver de dónde llega, hacia
          dónde salta y editarlo.
        </p>
      </div>
    )
  }

  const byId = new Map(states.map((s) => [s.id, s]))
  const outs = transitions.filter((t) => t.from_state_id === selected.id)
  const ins = transitions.filter((t) => t.to_state_id === selected.id)
  const candidateIds = new Set(outs.map((t) => t.to_state_id))
  candidateIds.add(selected.id)
  const candidates = states.filter((s) => !candidateIds.has(s.id))

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line)">
      <div className="flex items-center gap-2 border-b border-(--color-line) bg-(--color-paper-soft) px-4 py-3">
        <span
          className="h-2.5 w-2.5 flex-none rounded-full"
          style={{ background: selected.color }}
        />
        <p className="m-0 flex-1 text-[13px] font-semibold text-(--color-ink)">
          {selected.name}
        </p>
        <button type="button" onClick={onClear} aria-label="Cerrar">
          <X size={14} className="text-(--color-ink-faint)" />
        </button>
      </div>

      <div className="flex flex-col gap-3.5 p-4">
        <Field label="Nombre">
          <input
            key={selected.id}
            defaultValue={selected.name}
            onBlur={(e) => {
              const value = e.target.value.trim()
              if (value && value !== selected.name) {
                onUpdate(selected.id, { name: value })
              }
            }}
            className="input"
          />
        </Field>

        <div className="flex gap-3">
          <div className="flex-1">
            <Field label="Color">
              <ColorPicker
                value={selected.color}
                onChange={(color) => onUpdate(selected.id, { color })}
                size="sm"
                showTitles={false}
              />
            </Field>
          </div>
          <div className="w-[74px] flex-none">
            <Field label="Orden">
              <input
                key={selected.id}
                type="number"
                defaultValue={selected.sort_order}
                onBlur={(e) => {
                  const value = Number(e.target.value)
                  if (Number.isFinite(value) && value !== selected.sort_order) {
                    onUpdate(selected.id, { sort_order: value })
                  }
                }}
                className="input text-center font-mono"
              />
            </Field>
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <Switch
            checked={selected.is_initial}
            onChange={(checked) =>
              onUpdate(selected.id, { is_initial: checked })
            }
            label="Estado inicial"
            size="sm"
          />
          <Switch
            checked={selected.is_final}
            onChange={(checked) => onUpdate(selected.id, { is_final: checked })}
            label="Estado final"
            size="sm"
          />
        </div>

        <div className="border-t border-(--color-line) pt-3">
          <p className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-(--color-copper) uppercase">
            <ArrowUpRight size={13} /> Salta hacia ({outs.length})
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {outs.map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center gap-1 rounded-full border border-(--color-copper-ink)/30 bg-(--color-copper-soft) px-2 py-0.5 text-[11.5px] text-(--color-copper-ink)"
              >
                {byId.get(t.to_state_id)?.name ?? '?'}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRemoveTransition(t.id)}
                  aria-label="Quitar salto"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {addingTarget === '' ? (
              <button
                type="button"
                onClick={() => setAddingTarget(candidates[0]?.id ?? '')}
                disabled={candidates.length === 0}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-(--color-copper-ink)/40 px-2.5 py-0.5 text-[11.5px] text-(--color-copper-ink) disabled:opacity-50"
              >
                <Plus size={10} /> Añadir salto
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <select
                  value={addingTarget}
                  onChange={(e) => setAddingTarget(e.target.value)}
                  className="select w-auto text-xs"
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onAddTransition(selected.id, addingTarget)
                    setAddingTarget('')
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  {busy && <Loader2 size={13} className="animate-spin" />} OK
                </button>
              </span>
            )}
          </div>
        </div>

        <div className="border-t border-(--color-line) pt-3">
          <p className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-(--color-pine) uppercase">
            <ArrowDownLeft size={13} /> Llega desde ({ins.length})
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {ins.map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center rounded-full border border-(--color-line) bg-(--color-paper-soft) px-2 py-0.5 text-[11.5px] text-(--color-ink-soft)"
              >
                {byId.get(t.from_state_id)?.name ?? '?'}
              </span>
            ))}
            {ins.length === 0 && (
              <span className="text-xs text-(--color-ink-faint)">
                es un punto de entrada
              </span>
            )}
          </div>
        </div>

        {error && <p className="m-0 text-sm text-(--color-rust)">{error}</p>}
      </div>
    </div>
  )
}
