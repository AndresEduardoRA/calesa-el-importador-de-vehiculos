'use client'

import { useState } from 'react'
import { Check, Lock, Minus, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type {
  FlowRequirement,
  FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import type { DocumentType } from '@/types/database'

/**
 * «Qué pide para entrar»: los requisitos documentales de la fase seleccionada.
 *
 * El encuadre es **precondición para entrar**, no checklist de la fase actual,
 * y eso no es una elección de copy: es lo que evalúa `change_vehicle_state()`,
 * que consulta los requisitos del estado DESTINO. La otra semántica —lo
 * esperado hasta la fase actual inclusive— es la de `computeDocumentProgress`,
 * y vive en la ficha del vehículo. Conviven a propósito.
 */
export function StateRequirementsSection({
  vm,
  documentTypes,
  canWrite,
  busy,
  onAdd,
  onSetBlocking,
  onRemove,
  onRenameDocumentType,
}: {
  vm: FlowStateVM
  documentTypes: DocumentType[]
  canWrite: boolean
  busy: boolean
  onAdd: (documentTypeId: string) => void
  onSetBlocking: (requirementId: string, isBlocking: boolean) => void
  onRemove: (requirement: FlowRequirement) => void
  onRenameDocumentType: (documentTypeId: string, name: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [pick, setPick] = useState('')

  const used = new Set(vm.requirements.map((r) => r.documentTypeId))
  // Un mismo tipo dos veces en la misma fase haría que el medidor
  // aprobados/esperados cuente 2/2 donde corresponde 1/1: se saca de la lista.
  const candidates = documentTypes.filter((d) => d.is_active && !used.has(d.id))

  return (
    <section className="border-t border-(--color-line) px-4 py-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <h3 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Qué pide para entrar
        </h3>
        <span className="flex-1" />
        {canWrite && candidates.length > 0 && !adding && (
          <button
            type="button"
            onClick={() => {
              setPick(candidates[0]?.id ?? '')
              setAdding(true)
            }}
            className="text-[11.5px] font-medium text-(--color-copper-ink)"
          >
            Agregar
          </button>
        )}
      </div>

      {adding && (
        <div className="mb-2.5 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="select mb-2 w-full text-xs"
            aria-label="Tipo de documento"
          >
            {candidates.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <p className="m-0 mb-2 text-[11px] leading-snug text-(--color-ink-faint)">
            Entra como <strong>solo avisa</strong>. Para que bloquee la entrada
            a la fase hay que marcarlo después, a propósito: un bloqueante de
            más frena vehículos reales.
          </p>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy || !pick}
              onClick={() => {
                onAdd(pick)
                setAdding(false)
              }}
              className="btn btn-copper btn-sm"
            >
              <Check size={13} /> Agregar
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {vm.requirements.length === 0 && !adding && (
        <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          Esta fase no pide ningún documento. El medidor de un vehículo acá
          muestra «—», que significa «nadie definió qué se espera», no «está al
          día».
        </p>
      )}

      <div className="flex flex-col gap-2">
        {vm.requirements.map((r) => (
          <RequirementCard
            key={r.id}
            requirement={r}
            vehicles={vm.vehicles}
            stateName={vm.state.name}
            canWrite={canWrite}
            busy={busy}
            onSetBlocking={onSetBlocking}
            onRemove={onRemove}
            onRename={onRenameDocumentType}
          />
        ))}
      </div>
    </section>
  )
}

function RequirementCard({
  requirement: r,
  vehicles,
  stateName,
  canWrite,
  busy,
  onSetBlocking,
  onRemove,
  onRename,
}: {
  requirement: FlowRequirement
  vehicles: number
  stateName: string
  canWrite: boolean
  busy: boolean
  onSetBlocking: (id: string, isBlocking: boolean) => void
  onRemove: (r: FlowRequirement) => void
  onRename: (documentTypeId: string, name: string) => void
}) {
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(r.documentTypeName)

  return (
    <div
      className={cn(
        'rounded-xl border p-2.5',
        r.isBlocking
          ? 'border-(--color-rust-ink)/30 bg-(--color-surface)'
          : 'border-(--color-line) bg-(--color-paper-soft)',
      )}
    >
      <div className="mb-1.5 flex items-center gap-2">
        {r.isBlocking ? (
          <Lock size={13} className="flex-none text-(--color-rust-ink)" />
        ) : (
          <Minus size={13} className="flex-none text-(--color-ink-faint)" />
        )}

        {renaming ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onRename(r.documentTypeId, draft)
                setRenaming(false)
              }
              if (e.key === 'Escape') {
                setDraft(r.documentTypeName)
                setRenaming(false)
              }
            }}
            onBlur={() => {
              if (draft.trim() && draft.trim() !== r.documentTypeName) {
                onRename(r.documentTypeId, draft)
              } else {
                setDraft(r.documentTypeName)
              }
              setRenaming(false)
            }}
            className="input min-w-0 flex-1 !h-7 !text-[12.5px]"
            aria-label="Nombre del tipo de documento"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-(--color-ink)">
            {r.documentTypeName}
          </span>
        )}

        <span
          className={cn(
            'badge flex-none !text-[10px]',
            r.isBlocking ? 'badge-rust' : '',
          )}
        >
          {r.isBlocking ? 'bloquea' : 'solo avisa'}
        </span>
      </div>

      <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
        {r.isBlocking
          ? `Ningún vehículo entra a «${stateName}» sin este documento aprobado.${
              vehicles > 0 ? ` Hoy hay ${vehicles} adentro.` : ''
            }`
          : 'Aparece en el checklist del vehículo y en Archivos, pero no frena la fase.'}
      </p>

      {canWrite && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetBlocking(r.id, !r.isBlocking)}
            className="btn btn-ghost btn-sm !text-[11.5px]"
          >
            {r.isBlocking ? (
              <>
                <Minus size={12} /> Pasar a solo avisa
              </>
            ) : (
              <>
                <Lock size={12} /> Hacer que bloquee
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(r.documentTypeName)
              setRenaming(true)
            }}
            className="btn btn-ghost btn-sm !text-[11.5px]"
            title="Renombrar el tipo de documento en todo el catálogo"
          >
            <Pencil size={12} /> Renombrar
          </button>
          <span className="flex-1" />
          <button
            type="button"
            disabled={busy}
            onClick={() => onRemove(r)}
            aria-label={`Quitar ${r.documentTypeName}`}
            className="text-(--color-ink-faint) hover:text-(--color-rust-ink)"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
