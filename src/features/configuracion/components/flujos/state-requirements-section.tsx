'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  CalendarClock,
  Check,
  Lock,
  Minus,
  Pencil,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  formatMimeGroupsLabel,
  mimeTypesForGroups,
  MIME_GROUPS,
} from '@/features/configuracion/lib/document-mime-groups'
import {
  fieldTakesThreshold,
  formatThresholdPct,
  parseThresholdPct,
} from '@/features/configuracion/lib/flow-fields'
import {
  distinctFlows,
  FLOW_LABEL,
  FLOW_STRUCTURE,
  flowsLabel,
  nounForms,
  requirementName,
  stateRefFlow,
  type FlowKind,
  type FlowRequirement,
  type FlowStateRef,
  type FlowStateVM,
} from '@/features/configuracion/lib/flow-model'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from '@/features/configuracion/actions/state-requirement-actions'
import {
  impactSentence,
  type RequirementCandidate,
  type RequirementImpact,
} from '@/features/configuracion/lib/phase-out-of-rule'
import type { DocumentType } from '@/types/database'

const shapeNotice = (noun: string) =>
  `Cambiar esto no saca de la fase a los ${noun} que ya están adentro: se evalúa sólo al entrar.`

/** Estado del subformulario de cantidad/formato, compartido por alta y edición. */
interface ShapeDraft {
  minFiles: number
  /** Input controlado: `''` = sin tope (`max_files` NULL). «Un archivo» es `'1'`. */
  maxFiles: string
  restrictFormats: boolean
  mimeGroups: Set<string>
}

/** El alta de un requisito arranca en «un archivo» (mín. 1, máx. 1), no en «sin
 *  tope»: lo que no se toca queda como siempre se entendió. Sin tope se elige
 *  vaciando el máximo. */
function emptyShapeDraft(): ShapeDraft {
  return {
    minFiles: 1,
    maxFiles: '1',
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

const THRESHOLD_ERROR =
  'Poné el mínimo pagado: un porcentaje mayor que 0 y hasta 100.'

/** El campo «Mínimo pagado (%)» de un dato con umbral: en el alta y al cambiarlo. */
function ThresholdField({
  value,
  onChange,
}: {
  value: string
  onChange: (next: string) => void
}) {
  return (
    <label className="mb-2 block">
      <span className="mb-1 block text-[10.5px] text-(--color-ink-faint)">
        Mínimo pagado (%)
      </span>
      <input
        type="number"
        inputMode="decimal"
        min={0.01}
        max={100}
        step="any"
        required
        placeholder="50"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input w-full !h-8 !text-[12.5px]"
      />
      <span className="mt-1 block text-[10.5px] leading-snug text-(--color-ink-faint)">
        Del presupuesto de chapería, cuánto tiene que estar pagado (pagos de
        chapería confirmados y sin devolución) para entrar a esta fase.
      </span>
    </label>
  )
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
            onChange={(e) => {
              const minFiles = Math.max(1, Number(e.target.value) || 1)
              onChange({
                ...draft,
                minFiles,
                // Subir el mínimo por encima de un máximo puesto arrastra el
                // máximo (`''`, sin tope, no se toca): sin esto pedir «2» tras
                // el alta en «1» obligaba a corregir dos campos.
                maxFiles:
                  draft.maxFiles !== '' && Number(draft.maxFiles) < minFiles
                    ? String(minFiles)
                    : draft.maxFiles,
              })
            }}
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
            placeholder="sin tope"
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
 * Lo que explica una espera según quién espera, en una frase. Es el contrato de
 * docs/flujos-por-origen.md §3.3 y §3.4: un repuesto espera a SU vehículo o a SU unidad (una
 * entidad) y un vehículo o una unidad espera a TODOS sus repuestos en curso (muchas).
 *
 * `otherFlows` son los flujos que se ofrecen. Uno solo es el caso de siempre («su vehículo
 * llegó a la fase elegida de USA»); Repuestos con USA **y** China dice de cuál de los dos, porque
 * un proyecto está vinculado a uno solo.
 */
function waitMeaning(
  flowKind: FlowKind,
  otherFlows: readonly FlowKind[],
): string {
  if (flowKind !== 'parts') {
    return `${nounForms(flowKind).El} ${FLOW_STRUCTURE[flowKind].noun.one} no entra a la fase hasta que todos sus repuestos en curso llegaron a la fase elegida de ${flowsLabel(otherFlows)}: no cuentan los de stock ni los que terminaron sin llegar.`
  }
  const [only, ...rest] = distinctFlows(otherFlows)
  if (only && rest.length === 0) {
    return `El repuesto no entra a la fase hasta que su ${FLOW_STRUCTURE[only].noun.one} llegó a la fase elegida de ${FLOW_LABEL[only]}.`
  }
  return 'El repuesto no entra a la fase hasta que su vehículo de USA o su unidad de China (según a cuál esté vinculado su proyecto) llegó a la fase elegida.'
}

/**
 * «Qué pide para entrar»: los requisitos de la fase seleccionada — de
 * documento (con formatos y cantidad, A6), de dato (A6, catálogo de
 * `flow-fields.ts`) o una **espera a otro flujo** (E3, §3.2): que el otro flujo
 * llegue a una fase.
 *
 * El encuadre es **precondición para entrar**, no checklist de la fase actual,
 * y eso no es una elección de copy: es lo que evalúa `change_vehicle_state()`,
 * que consulta los requisitos del estado DESTINO. La otra semántica —lo
 * esperado hasta la fase actual inclusive— es la de `computeDocumentProgress`,
 * y vive en la ficha del vehículo. Conviven a propósito.
 */
export function StateRequirementsSection({
  kind: flowKind = 'usa',
  catalogHref = null,
  vm,
  documentTypes,
  canWrite,
  busy,
  onAdd,
  onSetBlocking,
  onEditShape,
  onSetThreshold,
  onRemove,
  onRenameDocumentType,
  waitOffer = null,
  onAddWait,
  onPreviewImpact,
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
  /** Cambiar el % de un requisito con umbral (sólo USA). Sin esto no se ofrece «Cambiar %». */
  onSetThreshold?: (requirementId: string, thresholdPct: number) => void
  onRemove: (requirement: FlowRequirement) => void
  onRenameDocumentType: (documentTypeId: string, name: string) => void
  /**
   * Las fases del OTRO flujo a las que se puede esperar, con su flujo (`null` = este
   * flujo no ofrece esperas: sin vínculo, o quien mira no puede escribirlas). Quien
   * llama ya sacó las jubiladas; acá se sacan las que esta fase ya espera. `flow` es el
   * de las fases que no declaran el suyo (`FlowStateRef.flow`); Repuestos ofrece las de USA
   * **y** las de China, cada una con el suyo.
   */
  waitOffer?: { flow: FlowKind; states: readonly FlowStateRef[] } | null
  onAddWait?: (waitStateId: string) => void
  /**
   * El «¿cuántos quedarían fuera de regla?» (H3) de un requisito que todavía no existe, que calcula la
   * base con el mismo evaluador que la RPC de cambio de fase. `null` = no se pudo calcular. Sin esto el
   * formulario de alta no cuenta nada.
   */
  onPreviewImpact?: (
    candidate: RequirementCandidate,
  ) => Promise<RequirementImpact | null>
}) {
  const caps = FLOW_STRUCTURE[flowKind]
  const fields = caps.requirementFields
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<'document' | 'field' | 'wait'>('document')
  const [documentTypeId, setDocumentTypeId] = useState('')
  const [fieldKey, setFieldKey] = useState('')
  const [waitStateId, setWaitStateId] = useState('')
  const [shape, setShape] = useState<ShapeDraft>(emptyShapeDraft())
  // El umbral de un dato que lo toma («Chapería pagada (umbral)»): obligatorio, sin valor de entrada.
  const [thresholdDraft, setThresholdDraft] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  // H3: cuántos quedarían fuera de regla con el candidato del formulario. `key` identifica el candidato
  // por el que se preguntó: una respuesta que llega tarde, de otro candidato, se descarta.
  const [impact, setImpact] = useState<{
    key: string
    value: RequirementImpact | null
  } | null>(null)

  function refreshImpact(
    nextKind: 'document' | 'field' | 'wait',
    docId: string,
    field: string,
    draft: ShapeDraft,
    pctText: string = thresholdDraft,
  ) {
    // Un dato con umbral se cuenta con el % que se tipeó; sin un % válido, no se cuenta nada.
    const pct = fieldTakesThreshold(field) ? parseThresholdPct(pctText) : null
    const candidate: RequirementCandidate | null =
      nextKind === 'field' && field
        ? fieldTakesThreshold(field)
          ? pct != null
            ? { kind: 'field', fieldKey: field, thresholdPct: pct }
            : null
          : { kind: 'field', fieldKey: field }
        : nextKind === 'document' && docId && validateShape(draft) === null
          ? {
              kind: 'document',
              documentTypeId: docId,
              ...shapeFromDraft(draft),
            }
          : null
    if (!onPreviewImpact || !candidate) {
      setImpact(null)
      return
    }
    const key = JSON.stringify(candidate)
    setImpact({ key, value: null })
    void onPreviewImpact(candidate).then((value) =>
      setImpact((current) => (current?.key === key ? { key, value } : current)),
    )
  }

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

  const usedWaitIds = new Set(
    vm.requirements.flatMap((r) => (r.wait ? [r.wait.stateId] : [])),
  )
  const waitCandidates =
    waitOffer && onAddWait
      ? waitOffer.states.filter((o) => !usedWaitIds.has(o.id))
      : []
  const offerFlow = waitOffer?.flow ?? flowKind
  // Los flujos que se ofrecen (de todas las fases ofrecidas, no sólo las que quedan por elegir:
  // el texto no cambia mientras se agregan esperas). Uno solo = «Fase de USA a la que espera».
  const offeredFlows = distinctFlows(
    waitOffer && waitOffer.states.length > 0
      ? waitOffer.states.map((o) => stateRefFlow(o, offerFlow))
      : [offerFlow],
  )
  const waitPickerLabel =
    offeredFlows.length > 1
      ? 'Fase de otro flujo a la que espera'
      : `Fase de ${flowsLabel(offeredFlows)} a la que espera`

  const hasCandidates =
    kind === 'document'
      ? docCandidates.length > 0
      : kind === 'field'
        ? fieldCandidates.length > 0
        : waitCandidates.length > 0
  // Sin datos en el catálogo del flujo no hay nada que elegir entre documento y
  // dato: sólo se ofrece documento. Hoy los dos flujos tienen catálogo (el de
  // repuestos se llenó en B3b); el guardia queda por si un flujo nace sin él.
  const offersFields = fields.length > 0

  // Un flujo sin documentos (ninguno hoy: China los trajo con C5) no ofrece «Documento»: arranca en lo que sí.
  const hasDocuments = caps.documentCatalog !== 'none'

  function openAdding() {
    setKind(
      hasDocuments ? 'document' : fieldCandidates.length > 0 ? 'field' : 'wait',
    )
    setDocumentTypeId(docCandidates[0]?.id ?? '')
    setFieldKey(fieldCandidates[0]?.fieldKey ?? '')
    setWaitStateId(waitCandidates[0]?.id ?? '')
    setShape(emptyShapeDraft())
    setThresholdDraft('')
    setFormError(null)
    setAdding(true)
    const firstKind = hasDocuments
      ? 'document'
      : fieldCandidates.length > 0
        ? 'field'
        : 'wait'
    refreshImpact(
      firstKind,
      docCandidates[0]?.id ?? '',
      fieldCandidates[0]?.fieldKey ?? '',
      emptyShapeDraft(),
      '',
    )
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
    } else if (kind === 'wait') {
      if (!waitStateId) {
        setFormError('Elegí una fase.')
        return
      }
      onAddWait?.(waitStateId)
    } else {
      if (!fieldKey) {
        setFormError('Elegí un dato.')
        return
      }
      if (fieldTakesThreshold(fieldKey)) {
        const thresholdPct = parseThresholdPct(thresholdDraft)
        if (thresholdPct == null) {
          setFormError(THRESHOLD_ERROR)
          return
        }
        onAdd({ kind: 'field', fieldKey, thresholdPct })
      } else {
        onAdd({ kind: 'field', fieldKey })
      }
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
          (docCandidates.length > 0 ||
            fieldCandidates.length > 0 ||
            waitCandidates.length > 0) && (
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
        waitCandidates.length === 0 &&
        !hasDocuments && (
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Todavía no hay nada que pedir en una fase de este flujo: los
            documentos y los datos de las {caps.noun.many} se agregan más
            adelante.
          </p>
        )}

      {canWrite &&
        !adding &&
        docCandidates.length === 0 &&
        fieldCandidates.length === 0 &&
        waitCandidates.length === 0 &&
        caps.documentCatalog === 'page' && (
          <p className="m-0 mb-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            No hay tipos de documento activos para pedir en esta fase
            {usedDocIds.size > 0 ? ' (ya pediste todos)' : ''}.
            {catalogHref && (
              <>
                {' '}
                Se cargan en{' '}
                <Link href={catalogHref} className="underline">
                  {caps.documentCatalogLabel}
                </Link>
                .
              </>
            )}
          </p>
        )}

      {adding && (
        <div className="mb-2.5 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
          {(offersFields || waitCandidates.length > 0) && (
            <SegmentedControl
              size="sm"
              className="mb-2"
              options={[
                ...(hasDocuments
                  ? [{ value: 'document', label: 'Documento' }]
                  : []),
                ...(offersFields ? [{ value: 'field', label: 'Dato' }] : []),
                ...(waitCandidates.length > 0
                  ? [{ value: 'wait', label: 'Espera' }]
                  : []),
              ]}
              value={kind}
              onChange={(v) => {
                setKind(v as 'document' | 'field' | 'wait')
                setFormError(null)
                refreshImpact(
                  v as 'document' | 'field' | 'wait',
                  documentTypeId,
                  fieldKey,
                  shape,
                )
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
                    onChange={(e) => {
                      setDocumentTypeId(e.target.value)
                      refreshImpact('document', e.target.value, fieldKey, shape)
                    }}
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
                    onChange={(next) => {
                      setShape(next)
                      refreshImpact('document', documentTypeId, fieldKey, next)
                    }}
                  />
                </>
              )}
            </>
          ) : kind === 'wait' ? (
            <>
              <p className="m-0 mb-1.5 text-[11px] font-semibold text-(--color-ink-soft)">
                Espera a otro flujo
              </p>
              <select
                value={waitStateId}
                onChange={(e) => setWaitStateId(e.target.value)}
                className="select mb-2 w-full text-xs"
                aria-label={waitPickerLabel}
              >
                {waitCandidates.map((o) => (
                  <option key={o.id} value={o.id}>
                    {`${o.name} (${FLOW_LABEL[stateRefFlow(o, offerFlow)]})`}
                  </option>
                ))}
              </select>
              <p className="m-0 mb-2 text-[11px] leading-snug text-(--color-ink-faint)">
                {waitMeaning(flowKind, offeredFlows)}
              </p>
            </>
          ) : fieldCandidates.length === 0 ? (
            <p className="m-0 mb-2 text-[11.5px] text-(--color-ink-faint)">
              Ya pediste todos los datos del catálogo en esta fase.
            </p>
          ) : (
            <>
              <select
                value={fieldKey}
                onChange={(e) => {
                  setFieldKey(e.target.value)
                  setFormError(null)
                  refreshImpact('field', documentTypeId, e.target.value, shape)
                }}
                className="select mb-2 w-full text-xs"
                aria-label="Dato"
              >
                {fieldCandidates.map((f) => (
                  <option key={f.fieldKey} value={f.fieldKey}>
                    {f.label}
                  </option>
                ))}
              </select>
              {fieldTakesThreshold(fieldKey) && (
                <ThresholdField
                  value={thresholdDraft}
                  onChange={(next) => {
                    setThresholdDraft(next)
                    setFormError(null)
                    refreshImpact(
                      'field',
                      documentTypeId,
                      fieldKey,
                      shape,
                      next,
                    )
                  }}
                />
              )}
            </>
          )}

          {impact?.value &&
            kind !== 'wait' &&
            impactSentence(flowKind, impact.value) && (
              <p
                data-testid="impact-hint"
                className="m-0 mb-2 text-[11.5px] leading-snug text-(--color-ink-soft)"
              >
                <strong>Si después lo hacés bloquear:</strong>{' '}
                {impactSentence(flowKind, impact.value)}
              </p>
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
          {flowKind === 'usa'
            ? 'Esta fase no pide ningún documento, dato ni espera. El medidor de un vehículo acá muestra «—», que significa «nadie definió qué se espera», no «está al día».'
            : `Esta fase no pide ningún documento, dato ni espera: cualquier ${caps.noun.one} puede entrar a ella sin cargar nada.`}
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
            {...(onSetThreshold ? { onSetThreshold } : {})}
            onRemove={onRemove}
            onRename={onRenameDocumentType}
          />
        ))}
      </div>
    </section>
  )
}

/** La frase de una espera en su tarjeta: qué frena, y a quiénes, en el flujo de quien espera. */
function describeWait(
  wait: NonNullable<FlowRequirement['wait']>,
  isBlocking: boolean,
  flowKind: FlowKind,
  stateName: string,
  entities: number,
): string {
  const flow = FLOW_LABEL[wait.flow]
  if (!isBlocking) {
    return `Se muestra como espera pendiente, pero no frena la fase.`
  }
  return flowKind === 'parts'
    ? `Ningún repuesto entra a «${stateName}» hasta que su ${FLOW_STRUCTURE[wait.flow].noun.one} llegó a «${wait.stateName}» de ${flow}.${entities > 0 ? ` Hoy hay ${entities} adentro.` : ''}`
    : `${nounForms(flowKind).Ningun} ${FLOW_STRUCTURE[flowKind].noun.one} entra a «${stateName}» hasta que sus repuestos en curso llegaron a «${wait.stateName}» de ${flow}.${entities > 0 ? ` Hoy hay ${entities} adentro.` : ''}`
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
  onSetThreshold,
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
  onSetThreshold?: (id: string, thresholdPct: number) => void
  onRemove: (r: FlowRequirement) => void
  onRename: (documentTypeId: string, name: string) => void
}) {
  const caps = FLOW_STRUCTURE[flowKind]
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(r.documentTypeName ?? '')
  const [editingShape, setEditingShape] = useState(false)
  const [shape, setShape] = useState<ShapeDraft>(() =>
    shapeDraftFromRequirement(r),
  )
  const [shapeError, setShapeError] = useState<string | null>(null)
  const [editingThreshold, setEditingThreshold] = useState(false)
  const [thresholdDraft, setThresholdDraft] = useState('')
  const [thresholdError, setThresholdError] = useState<string | null>(null)

  const name = requirementName(r)
  // «Chapería pagada (umbral) · al menos 50 %»: el % es de ESTA fase (cada fase pide el suyo).
  const displayName =
    r.thresholdPct != null
      ? `${name} · al menos ${formatThresholdPct(r.thresholdPct)} %`
      : name
  const formatLabel =
    r.kind === 'document' ? formatMimeGroupsLabel(r.allowedMimeTypes) : null
  const countLabel =
    r.kind === 'document'
      ? r.maxFiles != null
        ? r.minFiles === r.maxFiles
          ? `${r.minFiles} archivo${r.minFiles === 1 ? '' : 's'}`
          : `${r.minFiles} a ${r.maxFiles} archivos`
        : r.minFiles > 1
          ? `al menos ${r.minFiles} archivos, sin tope`
          : 'sin tope de archivos'
      : null
  const shapeCaption = [formatLabel, countLabel].filter(Boolean).join(' · ')

  function openEditThreshold() {
    setThresholdDraft(r.thresholdPct != null ? String(r.thresholdPct) : '')
    setThresholdError(null)
    setEditingThreshold(true)
  }

  function submitThreshold() {
    const pct = parseThresholdPct(thresholdDraft)
    if (pct == null) {
      setThresholdError(THRESHOLD_ERROR)
      return
    }
    setEditingThreshold(false)
    if (pct !== r.thresholdPct) {
      onSetThreshold?.(r.id, pct)
    }
  }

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
          <span
            className={cn(
              'min-w-0 flex-1 text-[12.5px] font-semibold text-(--color-ink)',
              // Con el % no se trunca: «· al menos 50 %» es lo que distingue esta fase (375 px).
              r.thresholdPct != null ? 'break-words' : 'truncate',
            )}
          >
            {displayName}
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

      {/* Paso 5: el tipo vence (se marca en el «Catálogo de documentos»). D6: un vencido cuenta como
          si faltara, así que «bloquea / solo avisa» vale también para el vencido. */}
      {r.documentTypeExpires && (
        <p className="m-0 mb-1 flex items-center gap-1 text-[11px] text-(--color-copper-ink)">
          <CalendarClock size={11} aria-hidden /> Vence · un vencido no cuenta
        </p>
      )}

      <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
        {r.wait
          ? describeWait(r.wait, r.isBlocking, flowKind, stateName, vehicles)
          : r.isBlocking
            ? r.documentTypeExpires
              ? `${nounForms(flowKind).Ningun} ${caps.noun.one} entra a «${stateName}» si este documento falta o está vencido.${vehicles > 0 ? ` Hoy hay ${vehicles} adentro.` : ''}`
              : `${nounForms(flowKind).Ningun} ${caps.noun.one} entra a «${stateName}» sin ${
                  r.kind === 'document'
                    ? 'este documento aprobado'
                    : r.thresholdPct != null
                      ? `al menos el ${formatThresholdPct(r.thresholdPct)} % del presupuesto de chapería pagado`
                      : 'este dato cargado'
                }.${vehicles > 0 ? ` Hoy hay ${vehicles} adentro.` : ''}`
            : r.kind === 'document'
              ? flowKind === 'usa'
                ? r.documentTypeExpires
                  ? 'Si falta o está vencido, aparece en el checklist del vehículo y en Archivos, pero no frena la fase.'
                  : 'Aparece en el checklist del vehículo y en Archivos, pero no frena la fase.'
                : 'Aparece como documento esperado del repuesto, pero no frena la fase.'
              : 'Aparece como dato esperado, pero no frena la fase.'}
      </p>

      {r.wait?.retired && (
        <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-(--color-rust-ink)">
          «{r.wait.stateName}» está jubilada: nadie nuevo llega a ella, así que
          sólo cumplen los que ya pasaron
          {r.isBlocking ? ' y el resto queda frenado' : ''}.
        </p>
      )}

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

      {editingThreshold && (
        <div className="mt-2 rounded-lg border border-(--color-line) bg-(--color-paper) p-2">
          <ThresholdField
            value={thresholdDraft}
            onChange={(next) => {
              setThresholdDraft(next)
              setThresholdError(null)
            }}
          />
          <p className="m-0 mb-2 text-[10.5px] leading-snug text-(--color-ink-faint)">
            Cambiarlo no saca de la fase a los {caps.noun.many} que ya están
            adentro: los que dejen de cumplir quedan fuera de regla.
          </p>
          {thresholdError && (
            <p className="m-0 mb-2 text-[11.5px] text-(--color-rust-ink)">
              {thresholdError}
            </p>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={submitThreshold}
              className="btn btn-copper btn-sm"
            >
              <Check size={13} /> Guardar
            </button>
            <button
              type="button"
              onClick={() => setEditingThreshold(false)}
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
          {r.thresholdPct != null && onSetThreshold && (
            <button
              type="button"
              onClick={openEditThreshold}
              className="btn btn-ghost btn-sm !text-[11.5px]"
            >
              <SlidersHorizontal size={12} /> Cambiar %
            </button>
          )}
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
