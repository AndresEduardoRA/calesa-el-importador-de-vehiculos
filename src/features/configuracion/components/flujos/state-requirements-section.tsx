'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Lock, Minus, Pencil, SlidersHorizontal, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  formatMimeGroupsLabel,
  mimeTypesForGroups,
  MIME_GROUPS,
} from '@/features/configuracion/lib/document-mime-groups'
import {
  FLOW_CAPABILITIES,
  requirementName,
  type FlowKind,
  type FlowRequirement,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from '@/features/configuracion/actions/state-requirement-actions'
import type { DocumentType } from '@/types/database'

const shapeNotice = (noun: string) =>
  `Cambiar esto no saca de la fase a los ${noun} que ya están adentro: se evalúa sólo al entrar.`

/** Estado del subformulario de cantidad/formato, compartido por alta y edición. */
interface ShapeDraft {
  minFiles: number
  maxFiles: string // input controlado: '' = sin tope
  restrictFormats: boolean
  mimeGroups: Set<string>
}

function emptyShapeDraft(): ShapeDraft {
  return {
    minFiles: 1,
    maxFiles: '',
    restrictFormats: false,
    mimeGroups: new Set(),
  }
}

function shapeDraftFromRequirement(r: FlowRequirement): ShapeDraft {
  return {
    minFiles: r.minFiles,
    maxFiles: r.maxFiles != null ? String(r.maxFiles) : '',
    restrictFormats: r.allowedMimeTypes != null,
    mimeGroups: new Set(
      MIME_GROUPS.filter((g) =>
        g.mimeTypes.every((m) => r.allowedMimeTypes?.includes(m)),
      ).map((g) => g.key),
    ),
  }
}

/** `null` = válido. Valida ANTES de llamar a la RPC (casos 2 y 3 de A6). */
function validateShape(draft: ShapeDraft): string | null {
  const max = draft.maxFiles === '' ? null : Number(draft.maxFiles)
  if (max != null && max < draft.minFiles) {
    return 'El máximo no puede ser menor que el mínimo.'
  }
  if (draft.restrictFormats && draft.mimeGroups.size === 0) {
    return 'Elegí al menos un formato.'
  }
  return null
}

function shapeFromDraft(draft: ShapeDraft): RequirementShapeInput {
  return {
    minFiles: draft.minFiles,
    maxFiles: draft.maxFiles === '' ? null : Number(draft.maxFiles),
    allowedMimeTypes: draft.restrictFormats
      ? mimeTypesForGroups([...draft.mimeGroups])
      : null,
  }
}

/** Dos `<input type="number">` + checkboxes de formato apilados (390px, §7). */
function ShapeFields({
  draft,
  noun,
  onChange,
}: {
  draft: ShapeDraft
  noun: string
  onChange: (next: ShapeDraft) => void
}) {
  return (
    <div className="mb-2 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-[10.5px] text-(--color-ink-faint)">
            Mínimo
          </span>
          <input
            type="number"
            min={1}
            value={draft.minFiles}
            onChange={(e) =>
              onChange({
                ...draft,
                minFiles: Math.max(1, Number(e.target.value) || 1),
              })
            }
            className="input w-full !h-8 !text-[12.5px]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10.5px] text-(--color-ink-faint)">
            Máximo (vacío = sin tope)
          </span>
          <input
            type="number"
            min={draft.minFiles}
            value={draft.maxFiles}
            onChange={(e) => onChange({ ...draft, maxFiles: e.target.value })}
            className="input w-full !h-8 !text-[12.5px]"
          />
        </label>
      </div>

      <label className="flex items-center gap-1.5 text-[11.5px] text-(--color-ink-soft)">
        <input
          type="checkbox"
          checked={draft.restrictFormats}
          onChange={(e) =>
            onChange({ ...draft, restrictFormats: e.target.checked })
          }
        />
        Restringir formatos
      </label>

      {draft.restrictFormats && (
        <div className="flex flex-col gap-1.5 pl-1">
          {MIME_GROUPS.map((g) => (
            <label
              key={g.key}
              className="flex items-center gap-2 text-[12px] text-(--color-ink)"
            >
              <input
                type="checkbox"
                checked={draft.mimeGroups.has(g.key)}
                onChange={(e) => {
                  const next = new Set(draft.mimeGroups)
                  if (e.target.checked) {
                    next.add(g.key)
                  } else {
                    next.delete(g.key)
                  }
                  onChange({ ...draft, mimeGroups: next })
                }}
              />
              {g.label}
            </label>
          ))}
        </div>
      )}

      <p className="m-0 text-[10.5px] leading-snug text-(--color-ink-faint)">
        {shapeNotice(noun)}
      </p>
    </div>
  )
}

/**
 * «Qué pide para entrar»: los requisitos de la fase seleccionada — de
 * documento (con formatos y cantidad, A6) o de dato (A6, catálogo de
 * `flow-fields.ts`).
 *
 * El encuadre es **precondición para entrar**, no checklist de la fase actual,
 * y eso no es una elección de copy: es lo que evalúa `change_vehicle_state()`,
 * que consulta los requisitos del estado DESTINO. La otra semántica —lo
 * esperado hasta la fase actual inclusive— es la de `computeDocumentProgress`,
 * y vive en la ficha del vehículo. Conviven a propósito.
 */
export function StateRequirementsSection({
  kind: flowKind = 'vehicles',
  catalogHref = null,
  vm,
  documentTypes,
  canWrite,
  busy,
  onAdd,
  onSetBlocking,
  onEditShape,
  onRemove,
  onRenameDocumentType,
}: {
  /**
   * El flujo. Decide qué datos se ofrecen (`requirementFields`: las claves
   * `item.*` en repuestos, desde B3b) y si «Renombrar» está (el catálogo de
   * documentos de repuestos se edita en `/repuestos/catalogos`).
   */
  kind?: FlowKind
  /** Dónde se cargan los tipos de documento cuando no es acá (repuestos). */
  catalogHref?: string | null
  vm: FlowStateVM
  documentTypes: DocumentType[]
  canWrite: boolean
  busy: boolean
  onAdd: (input: AddRequirementInput) => void
  onSetBlocking: (requirementId: string, isBlocking: boolean) => void
  onEditShape: (requirementId: string, input: RequirementShapeInput) => void
  onRemove: (requirement: FlowRequirement) => void
  onRenameDocumentType: (documentTypeId: string, name: string) => void
}) {
  const caps = FLOW_CAPABILITIES[flowKind]
  const fields = caps.requirementFields
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<'document' | 'field'>('document')
  const [documentTypeId, setDocumentTypeId] = useState('')
  const [fieldKey, setFieldKey] = useState('')
  const [shape, setShape] = useState<ShapeDraft>(emptyShapeDraft())
  const [formError, setFormError] = useState<string | null>(null)

  const usedDocIds = new Set(
    vm.requirements
      .filter((r) => r.kind === 'document')
      .map((r) => r.documentTypeId),
  )
  // Un mismo tipo dos veces en la misma fase haría que el medidor
  // aprobados/esperados cuente 2/2 donde corresponde 1/1: se saca de la lista.
  const docCandidates = documentTypes.filter(
    (d) => d.is_active && !usedDocIds.has(d.id),
  )

  const usedFieldKeys = new Set(
    vm.requirements.filter((r) => r.kind === 'field').map((r) => r.fieldKey),
  )
  const fieldCandidates = fields.filter((f) => !usedFieldKeys.has(f.fieldKey))

  const hasCandidates =
    kind === 'document' ? docCandidates.length > 0 : fieldCandidates.length > 0
  // Sin datos en el catálogo del flujo no hay nada que elegir entre documento y
  // dato: sólo se ofrece documento. Hoy los dos flujos tienen catálogo (el de
  // repuestos se llenó en B3b); el guardia queda por si un flujo nace sin él.
  const offersFields = fields.length > 0

  function openAdding() {
    setKind('document')
    setDocumentTypeId(docCandidates[0]?.id ?? '')
    setFieldKey(fieldCandidates[0]?.fieldKey ?? '')
    setShape(emptyShapeDraft())
    setFormError(null)
    setAdding(true)
  }

  function submitAdd() {
    if (kind === 'document') {
      if (!documentTypeId) {
        setFormError('Elegí un tipo de documento.')
        return
      }
      const shapeError = validateShape(shape)
      if (shapeError) {
        setFormError(shapeError)
        return
      }
      onAdd({ kind: 'document', documentTypeId, ...shapeFromDraft(shape) })
    } else {
      if (!fieldKey) {
        setFormError('Elegí un dato.')
        return
      }
      onAdd({ kind: 'field', fieldKey })
    }
    setAdding(false)
    setFormError(null)
  }

  return (
    <section className="border-t border-(--color-line) px-4 py-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <h3 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Qué pide para entrar
        </h3>
        <span className="flex-1" />
        {canWrite &&
          !adding &&
          (docCandidates.length > 0 || fieldCandidates.length > 0) && (
            <button
              type="button"
              onClick={openAdding}
              className="text-[11.5px] font-medium text-(--color-copper-ink)"
            >
              Agregar
            </button>
          )}
      </div>

      {canWrite &&
        !adding &&
        docCandidates.length === 0 &&
        fieldCandidates.length === 0 &&
        caps.documentCatalog === 'page' && (
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            No hay tipos de documento activos para pedir en esta fase
            {usedDocIds.size > 0 ? ' (ya pediste todos)' : ''}.
            {catalogHref && (
              <>
                {' '}
                Se cargan en{' '}
                <Link href={catalogHref} className="underline">
                  Catálogos de repuestos
                </Link>
                .
              </>
            )}
          </p>
        )}

      {adding && (
        <div className="mb-2.5 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
          {offersFields && (
            <SegmentedControl
              size="sm"
              className="mb-2"
              options={[
                { value: 'document', label: 'Documento' },
                { value: 'field', label: 'Dato' },
              ]}
              value={kind}
              onChange={(v) => {
                setKind(v as 'document' | 'field')
                setFormError(null)
              }}
              ariaLabel="Tipo de requisito"
            />
          )}

          {kind === 'document' ? (
            <>
              {docCandidates.length === 0 ? (
                <p className="m-0 mb-2 text-[11.5px] text-(--color-ink-faint)">
                  Ya pediste todos los tipos de documento activos en esta fase.
                </p>
              ) : (
                <>
                  <select
                    value={documentTypeId}
                    onChange={(e) => setDocumentTypeId(e.target.value)}
                    className="select mb-2 w-full text-xs"
                    aria-label="Tipo de documento"
                  >
                    {docCandidates.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <ShapeFields
                    draft={shape}
                    noun={caps.noun.many}
                    onChange={setShape}
                  />
                </>
              )}
            </>
          ) : fieldCandidates.length === 0 ? (
            <p className="m-0 mb-2 text-[11.5px] text-(--color-ink-faint)">
              Ya pediste todos los datos del catálogo en esta fase.
            </p>
          ) : (
            <select
              value={fieldKey}
              onChange={(e) => setFieldKey(e.target.value)}
              className="select mb-2 w-full text-xs"
              aria-label="Dato"
            >
              {fieldCandidates.map((f) => (
                <option key={f.fieldKey} value={f.fieldKey}>
                  {f.label}
                </option>
              ))}
            </select>
          )}

          <p className="m-0 mb-2 text-[11px] leading-snug text-(--color-ink-faint)">
            Entra como <strong>solo avisa</strong>. Para que bloquee la entrada
            a la fase hay que marcarlo después, a propósito: un bloqueante de
            más frena {caps.noun.many} reales.
          </p>

          {formError && (
            <p className="m-0 mb-2 text-[11.5px] text-(--color-rust-ink)">
              {formError}
            </p>
          )}

          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy || !hasCandidates}
              onClick={submitAdd}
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
          {flowKind === 'vehicles'
            ? 'Esta fase no pide ningún documento ni dato. El medidor de un vehículo acá muestra «—», que significa «nadie definió qué se espera», no «está al día».'
            : 'Esta fase no pide ningún documento ni dato: cualquier repuesto puede entrar a ella sin cargar nada.'}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {vm.requirements.map((r) => (
          <RequirementCard
            key={r.id}
            requirement={r}
            kind={flowKind}
            vehicles={vm.vehicles}
            stateName={vm.state.name}
            canWrite={canWrite}
            busy={busy}
            onSetBlocking={onSetBlocking}
            onEditShape={onEditShape}
            onRemove={onRemove}
            onRename={onRenameDocumentType}
          />
        ))}
      </div>
    </section>
  )
}

function RequirementCard({
  kind: flowKind,
  requirement: r,
  vehicles,
  stateName,
  canWrite,
  busy,
  onSetBlocking,
  onEditShape,
  onRemove,
  onRename,
}: {
  kind: FlowKind
  requirement: FlowRequirement
  vehicles: number
  stateName: string
  canWrite: boolean
  busy: boolean
  onSetBlocking: (id: string, isBlocking: boolean) => void
  onEditShape: (id: string, input: RequirementShapeInput) => void
  onRemove: (r: FlowRequirement) => void
  onRename: (documentTypeId: string, name: string) => void
}) {
  const caps = FLOW_CAPABILITIES[flowKind]
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(r.documentTypeName ?? '')
  const [editingShape, setEditingShape] = useState(false)
  const [shape, setShape] = useState<ShapeDraft>(() =>
    shapeDraftFromRequirement(r),
  )
  const [shapeError, setShapeError] = useState<string | null>(null)

  const name = requirementName(r)
  const formatLabel =
    r.kind === 'document' ? formatMimeGroupsLabel(r.allowedMimeTypes) : null
  const countLabel =
    r.kind === 'document'
      ? r.maxFiles != null
        ? r.minFiles === r.maxFiles
          ? `${r.minFiles} archivo${r.minFiles === 1 ? '' : 's'}`
          : `${r.minFiles} a ${r.maxFiles} archivos`
        : r.minFiles > 1
          ? `al menos ${r.minFiles} archivos`
          : null
      : null
  const shapeCaption = [formatLabel, countLabel].filter(Boolean).join(' · ')

  function openEditShape() {
    setShape(shapeDraftFromRequirement(r))
    setShapeError(null)
    setEditingShape(true)
  }

  function submitShape() {
    const error = validateShape(shape)
    if (error) {
      setShapeError(error)
      return
    }
    onEditShape(r.id, shapeFromDraft(shape))
    setEditingShape(false)
  }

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

        {renaming && r.kind === 'document' && r.documentTypeId ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onRename(r.documentTypeId as string, draft)
                setRenaming(false)
              }
              if (e.key === 'Escape') {
                setDraft(r.documentTypeName ?? '')
                setRenaming(false)
              }
            }}
            onBlur={() => {
              if (draft.trim() && draft.trim() !== r.documentTypeName) {
                onRename(r.documentTypeId as string, draft)
              } else {
                setDraft(r.documentTypeName ?? '')
              }
              setRenaming(false)
            }}
            className="input min-w-0 flex-1 !h-7 !text-[12.5px]"
            aria-label="Nombre del tipo de documento"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-(--color-ink)">
            {name}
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

      {shapeCaption && (
        <p className="m-0 mb-1 text-[11px] text-(--color-ink-faint)">
          {shapeCaption}
        </p>
      )}

      <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
        {r.isBlocking
          ? `Ningún ${caps.noun.one} entra a «${stateName}» sin ${
              r.kind === 'document'
                ? 'este documento aprobado'
                : 'este dato cargado'
            }.${vehicles > 0 ? ` Hoy hay ${vehicles} adentro.` : ''}`
          : r.kind === 'document'
            ? flowKind === 'vehicles'
              ? 'Aparece en el checklist del vehículo y en Archivos, pero no frena la fase.'
              : 'Aparece como documento esperado del repuesto, pero no frena la fase.'
            : 'Aparece como dato esperado, pero no frena la fase.'}
      </p>

      {editingShape && r.kind === 'document' && (
        <div className="mt-2 rounded-lg border border-(--color-line) bg-(--color-paper) p-2">
          <ShapeFields
            draft={shape}
            noun={caps.noun.many}
            onChange={setShape}
          />
          {shapeError && (
            <p className="m-0 mb-2 text-[11.5px] text-(--color-rust-ink)">
              {shapeError}
            </p>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={submitShape}
              className="btn btn-copper btn-sm"
            >
              <Check size={13} /> Guardar
            </button>
            <button
              type="button"
              onClick={() => setEditingShape(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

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
          {r.kind === 'document' && (
            <>
              {caps.documentCatalog === 'modal' && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(r.documentTypeName ?? '')
                    setRenaming(true)
                  }}
                  className="btn btn-ghost btn-sm !text-[11.5px]"
                  title="Renombrar el tipo de documento en todo el catálogo"
                >
                  <Pencil size={12} /> Renombrar
                </button>
              )}
              <button
                type="button"
                onClick={openEditShape}
                className="btn btn-ghost btn-sm !text-[11.5px]"
              >
                <SlidersHorizontal size={12} /> Editar formatos
              </button>
            </>
          )}
          <span className="flex-1" />
          <button
            type="button"
            disabled={busy}
            onClick={() => onRemove(r)}
            aria-label={`Quitar ${name}`}
            className="text-(--color-ink-faint) hover:text-(--color-rust-ink)"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
