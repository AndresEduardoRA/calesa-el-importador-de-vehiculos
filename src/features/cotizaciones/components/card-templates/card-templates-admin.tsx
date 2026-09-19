'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { parseAsStringEnum, useQueryState } from 'nuqs'
import { toast } from 'sonner'
import { AlertTriangle } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtDateTime } from '@/lib/dates'
import { useLogoDataUrl } from '@/features/share/editor/hooks/use-logo-data-url'
import { OriginTabs } from '@/features/cotizaciones/components/formulas/origin-tabs'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import {
  moveFixedRow,
  removeColumnFromDefinition,
  removeFixedRow,
  resizeColumn,
  setCellContentAt,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  moveGroup,
  moveItemRow,
  removeGroup,
  removeItemRow,
} from '@/features/cotizaciones/lib/card-templates/groups'
import {
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import { layoutOf } from '@/features/cotizaciones/lib/card-templates/layout'
import {
  enterAddress,
  levelOfAddress,
  moveBlock,
  moveCellSpatially,
  moveColumn,
  moveRow,
} from '@/features/cotizaciones/lib/card-templates/navigation'
import {
  isEditableTarget,
  resolveCardEditorKey,
} from '@/features/cotizaciones/lib/card-templates/keyboard'
import { useCardTemplateHistories } from '@/features/cotizaciones/hooks/use-card-template-editor'
import {
  CardCanvas,
  CanvasToolbar,
  HiddenRowsStrip,
  type CanvasScale,
} from './canvas'
import { Inspector } from './inspector'
import { EditorHeader } from './editor-header'
import { CardTemplateDraftNotice } from './card-template-draft-notice'
import { CardTemplateViewingNotice } from './card-template-viewing-notice'
import { CardTemplatePublishModal } from './card-template-publish-modal'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type { ImportSource } from '@/types/database'

type SaveDraftResult = { error: string } | { ok: true; draftId: string }
type PublishResult = { error: string } | { ok: true; version: number }

const CARD: NodeAddress = { kind: 'card' }
const ORIGINS: readonly ImportSource[] = ['usa', 'china', 'office']
const ORIGIN_LABEL: Record<ImportSource, string> = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
}

/** ↑/↓ (o Alt+Inicio/Fin) desde una celda mueve SU fila (§6): resuelve la
 *  dirección de la fila a partir de cualquier celda, o la deja pasar si ya
 *  es una fila. */
function rowAddressOf(address: NodeAddress): NodeAddress | undefined {
  if (address.kind === 'fixed-row' || address.kind === 'item-row') {
    return address
  }
  if (address.kind === 'fixed-cell') {
    return { kind: 'fixed-row', section: address.section, rowId: address.rowId }
  }
  if (address.kind === 'item-cell') {
    return { kind: 'item-row', groupId: address.groupId, rowId: address.rowId }
  }
  return undefined
}

/** Repite `step` hasta `times` veces o hasta que deje de cambiar algo — así
 *  `Alt+Inicio`/`Alt+Fin` ("al extremo") es UN solo paso de deshacer, no
 *  varios (§5: "un arrastre/gesto es un paso"). */
function repeatMove<T>(value: T, times: number, step: (v: T) => T): T {
  let next = value
  for (let i = 0; i < times; i++) {
    const after = step(next)
    if (after === next) {
      break
    }
    next = after
  }
  return next
}

/**
 * El editor de plantillas de tarjeta, completo (docs/rediseno/
 * plantillas-tarjeta-plan.md, commit 6 de §14): el lienzo del commit 5 con
 * la edición conectada — `CardTemplatesAdmin` sigue siendo el único dueño
 * del estado (§3.b), ahora sobre `useCardTemplateHistories` en vez de un
 * `useState` de la definición completa. Reemplaza tanto a la pantalla de
 * ocho paneles como al lienzo de solo lectura del commit 5.
 */
export function CardTemplatesAdmin({
  history,
  previewContexts,
  variablesBySource,
  onSaveDraft,
  onPublish,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  history: Record<ImportSource, CardTemplateVersionHistoryRow[]>
  previewContexts: Record<ImportSource, CardContext | null>
  variablesBySource: Record<ImportSource, Record<string, CardVariableMeta>>
  onSaveDraft: (
    source: ImportSource,
    definition: QuoteCardDefinition,
    expectedPublishedId: string,
    label?: string,
    note?: string,
  ) => Promise<SaveDraftResult>
  onPublish: (
    draftId: string,
    expectedPublishedId: string,
    note: string,
  ) => Promise<PublishResult>
  onLoadIntoDraft: (
    targetVersionId: string,
    expectedPublishedId: string,
  ) => Promise<SaveDraftResult>
  onDiscardDraft: (
    draftId: string,
    expectedPublishedId: string,
  ) => Promise<{ error: string } | { ok: true }>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const logo = useLogoDataUrl()

  const [origin, setOrigin] = useQueryState(
    'origen',
    parseAsStringEnum<ImportSource>(['usa', 'china', 'office'])
      .withDefault('usa')
      .withOptions({ shallow: true, history: 'replace' }),
  )
  const [busy, setBusy] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [scale, setScale] = useState<CanvasScale>('fit')
  const [measuredHeight, setMeasuredHeight] = useState(0)

  const baseDefinitions: Partial<Record<ImportSource, QuoteCardDefinition>> =
    Object.fromEntries(
      ORIGINS.map((source) => {
        const rows = history[source]
        const draft = rows.find((r) => r.status === 'draft')
        const published = rows.find((r) => r.status === 'published')
        const definition = (draft?.definition ?? published?.definition) as
          QuoteCardDefinition | undefined
        return [source, definition]
      }).filter(([, definition]) => definition != null),
    )
  const { editors, resetOrigin } = useCardTemplateHistories(baseDefinitions)

  const rows = history[origin]
  const publishedRow = rows.find((r) => r.status === 'published') ?? null
  const draftRow = rows.find((r) => r.status === 'draft') ?? null
  const editor = editors[origin]
  const baseDefinition = baseDefinitions[origin]

  // Ver una versión que no es el borrador (§4.g, §10 caso 6): estado propio
  // por origen, se resetea a "editando el borrador" al cambiar de pestaña —
  // mismo patrón de "computar durante el render" que ya usaba esta pantalla.
  const [viewOrigin, setViewOrigin] = useState<ImportSource>(origin)
  const [viewMode, setViewMode] = useState<string>('draft')
  const [viewSelection, setViewSelection] = useState<NodeAddress>(CARD)
  if (viewOrigin !== origin) {
    setViewOrigin(origin)
    setViewMode('draft')
    setViewSelection(CARD)
  }

  const isEditing = viewMode === 'draft'
  const viewedRow = isEditing
    ? null
    : (rows.find((r) => r.id === viewMode) ?? null)
  const historySelectedId = isEditing
    ? (draftRow?.id ?? publishedRow?.id ?? null)
    : (viewedRow?.id ?? null)

  const definition = isEditing ? editor?.definition : viewedRow?.definition
  const selection = isEditing ? (editor?.selection ?? CARD) : viewSelection
  const canEdit = isEditing ? editor : undefined

  const variables = variablesBySource[origin]
  const validation = definition
    ? validateCardDefinition(definition, Object.keys(variables), origin)
    : { errors: [], warnings: [] }
  const changedCount =
    editor && baseDefinition
      ? diffCardDefinition(baseDefinition, editor.definition).length
      : 0
  const context = previewContexts[origin]
  const layout = definition && context ? layoutOf(definition, context) : null

  const dirtyByOrigin: Partial<Record<ImportSource, boolean>> =
    Object.fromEntries(
      ORIGINS.map((source) => {
        const hasDraft = history[source].some((r) => r.status === 'draft')
        return [
          source,
          hasDraft || (editors[source]?.hasUnsavedChanges ?? false),
        ]
      }),
    )

  // §7.a: aviso de `beforeunload` con cambios sin guardar en CUALQUIER
  // origen — no sólo el activo.
  useEffect(() => {
    const anyDirty = ORIGINS.some((s) => editors[s]?.hasUnsavedChanges)
    if (!anyDirty) {
      return
    }
    function handler(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [editors])

  function changeOrigin(next: ImportSource) {
    setOrigin(next)
  }

  function selectAddress(address: NodeAddress) {
    if (isEditing) {
      editor?.select(address)
    } else {
      setViewSelection(address)
    }
  }

  function selectVersion(row: CardTemplateVersionHistoryRow) {
    setViewMode(row.status === 'draft' ? 'draft' : row.id)
    setViewSelection(CARD)
  }

  async function handleBack() {
    const dirtyOrigins = ORIGINS.filter((s) => editors[s]?.hasUnsavedChanges)
    if (dirtyOrigins.length > 0) {
      const labels = dirtyOrigins.map((s) => ORIGIN_LABEL[s]).join(' y ')
      const ok = await confirm(
        `Tenés cambios sin guardar en ${labels}. Si salís ahora se pierden.`,
        { title: 'Salir sin guardar', confirmLabel: 'Salir sin guardar' },
      )
      if (!ok) {
        return
      }
    }
    router.push('/configuracion/cotizacion')
  }

  async function run<T extends { error: string } | { ok: true }>(
    fn: () => Promise<T>,
  ): Promise<Exclude<T, { error: string }> | null> {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if ('error' in res) {
      toast.error(res.error)
      return null
    }
    return res as Exclude<T, { error: string }>
  }

  async function saveDraft() {
    if (!editor || !publishedRow) {
      return
    }
    const res = await run(() =>
      onSaveDraft(origin, editor.definition, publishedRow.id),
    )
    if (res) {
      editor.markSaved()
      router.refresh()
      toast.success('Borrador guardado')
    }
  }

  async function loadIntoDraft(row: CardTemplateVersionHistoryRow) {
    if (!publishedRow) {
      return
    }
    if (draftRow || editor?.hasUnsavedChanges) {
      const lost = draftRow
        ? diffCardDefinition(publishedRow.definition, draftRow.definition)
            .length
        : changedCount
      const message = draftRow
        ? `Vas a reemplazar el borrador guardado (${lost} campo${lost === 1 ? '' : 's'} distinto${lost === 1 ? '' : 's'} de la v${publishedRow.version}, creado ${fmtDateTime(draftRow.createdAt)} por ${draftRow.createdBy?.fullName ?? 'alguien'}) por la v${row.version}. Esto no publica nada: vas a poder revisar y editar antes de publicar.`
        : `Tenés ${lost} cambio${lost === 1 ? '' : 's'} sin guardar en el editor que se van a perder al cargar la v${row.version}. Esto no publica nada: vas a poder revisar y editar antes de publicar.`

      const ok = await confirm(message, {
        title: 'Cargar versión en el borrador',
        confirmLabel: 'Cargar y descartar lo actual',
      })
      if (!ok) {
        return
      }
    }
    const res = await run(() => onLoadIntoDraft(row.id, publishedRow.id))
    if (res) {
      resetOrigin(origin, row.definition)
      setViewMode('draft')
      setViewSelection(CARD)
      router.refresh()
      toast.success(`Cargada la v${row.version} en el borrador`)
    }
  }

  async function discardDraftServer(row: CardTemplateVersionHistoryRow) {
    if (!publishedRow) {
      return
    }
    const lost = diffCardDefinition(
      publishedRow.definition,
      row.definition,
    ).length
    const message = `Vas a borrar el borrador (creado ${fmtDateTime(row.createdAt)} por ${row.createdBy?.fullName ?? 'alguien'}), con ${lost} campo${lost === 1 ? '' : 's'} distinto${lost === 1 ? '' : 's'} de la v${publishedRow.version ?? '—'} publicada.${editor?.hasUnsavedChanges ? ' También se pierden tus ediciones sin guardar en pantalla.' : ''} Esta acción no se puede deshacer.`
    const ok = await confirm(message, {
      title: 'Descartar borrador',
      confirmLabel: 'Descartar borrador',
    })
    if (!ok) {
      return
    }
    const res = await run(() => onDiscardDraft(row.id, publishedRow.id))
    if (res) {
      resetOrigin(origin, publishedRow.definition)
      setViewMode('draft')
      setViewSelection(CARD)
      router.refresh()
      toast.success('Borrador descartado')
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!definition || !layout) {
      return
    }
    const level = levelOfAddress(selection)
    const action = resolveCardEditorKey(
      {
        key: e.key,
        code: e.code,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        repeat: e.repeat,
        target: isEditableTarget(e.target as HTMLElement)
          ? { tagName: (e.target as HTMLElement).tagName }
          : null,
      },
      level,
    )
    if (!action) {
      return
    }

    if (action.type === 'escape') {
      const parent = parentAddress(selection)
      if (parent) {
        e.preventDefault()
        selectAddress(parent)
      }
      return
    }
    if (action.type === 'enter') {
      const next = enterAddress(definition, layout, selection)
      if (next) {
        e.preventDefault()
        selectAddress(next)
      }
      return
    }
    if (action.type === 'arrow') {
      e.preventDefault()
      const next =
        level === 'cell'
          ? moveCellSpatially(layout, selection, action.direction)
          : level === 'row'
            ? moveRow(definition, selection, action.direction as 'up' | 'down')
            : level === 'group'
              ? moveBlock(
                  definition,
                  selection,
                  action.direction as 'up' | 'down',
                )
              : level === 'column'
                ? moveColumn(
                    definition,
                    selection,
                    action.direction as 'left' | 'right',
                  )
                : undefined
      if (next) {
        selectAddress(next)
      }
      return
    }

    // Todo lo demás muta: sólo corre editando el borrador — nunca viendo una
    // versión archivada o publicada (§10 caso 6).
    if (!canEdit) {
      return
    }

    if (action.type === 'save') {
      e.preventDefault()
      saveDraft()
      return
    }
    if (action.type === 'undo') {
      e.preventDefault()
      canEdit.undo()
      return
    }
    if (action.type === 'redo') {
      e.preventDefault()
      canEdit.redo()
      return
    }
    if (action.type === 'resize' && selection.kind === 'column') {
      e.preventDefault()
      const columnId = selection.columnId
      canEdit.edit((d) => resizeColumn(d, columnId, action.deltaPx), {
        label: 'ancho de columna',
        coalesceKey: `resize-column:${columnId}`,
      })
      return
    }
    if (action.type === 'move') {
      e.preventDefault()
      const dir: 'up' | 'down' =
        action.direction === 'start' || action.direction === 'up'
          ? 'up'
          : 'down'
      const times =
        action.direction === 'start' || action.direction === 'end' ? 200 : 1
      const rowAddr =
        selection.kind === 'group' ? selection : rowAddressOf(selection)
      if (!rowAddr) {
        return
      }
      if (rowAddr.kind === 'fixed-row') {
        const { section, rowId } = rowAddr
        canEdit.edit(
          (d) =>
            repeatMove(d, times, (cur) =>
              moveFixedRow(cur, section, rowId, dir),
            ),
          { label: 'mover fila' },
        )
      } else if (rowAddr.kind === 'item-row') {
        const { groupId, rowId } = rowAddr
        canEdit.edit(
          (d) =>
            repeatMove(d, times, (cur) =>
              moveItemRow(cur, groupId, rowId, dir),
            ),
          { label: 'mover fila' },
        )
      } else if (rowAddr.kind === 'group') {
        const { groupId } = rowAddr
        canEdit.edit(
          (d) => repeatMove(d, times, (cur) => moveGroup(cur, groupId, dir)),
          { label: 'mover grupo' },
        )
      }
      return
    }
    if (action.type === 'delete') {
      e.preventDefault()
      if (selection.kind === 'fixed-row') {
        const { section, rowId } = selection
        canEdit.edit((d) => removeFixedRow(d, section, rowId), {
          label: 'eliminar fila',
          selection: parentAddress(selection) ?? CARD,
        })
      } else if (selection.kind === 'item-row') {
        const { groupId, rowId } = selection
        canEdit.edit((d) => removeItemRow(d, groupId, rowId), {
          label: 'eliminar fila',
          selection: parentAddress(selection) ?? CARD,
        })
      } else if (selection.kind === 'group') {
        canEdit.edit((d) => removeGroup(d, selection.groupId), {
          label: 'eliminar grupo',
          selection: CARD,
        })
      } else if (selection.kind === 'column') {
        const columns = definition.columns
        const idx = columns.findIndex((c) => c.id === selection.columnId)
        const isLast = idx === columns.length - 1
        const neighbor = isLast ? columns[idx - 1] : columns[idx + 1]
        if (neighbor && columns.length > 1) {
          canEdit.edit(
            (d) =>
              removeColumnFromDefinition(d, selection.columnId, neighbor.id),
            { label: 'quitar columna', selection: CARD },
          )
        }
      } else if (
        selection.kind === 'fixed-cell' ||
        selection.kind === 'item-cell' ||
        selection.kind === 'group-aside' ||
        selection.kind === 'totals-aside'
      ) {
        canEdit.edit((d) => setCellContentAt(d, selection, { kind: 'blank' }), {
          label: 'vaciar celda',
        })
      }
    }
  }

  if (!definition || !editor) {
    return (
      <div className="flex h-dvh flex-col gap-4 bg-(--color-paper) p-4">
        <OriginTabs
          active={origin}
          dirty={dirtyByOrigin}
          onChange={changeOrigin}
        />
        <EmptyState
          icon={<AlertTriangle size={24} />}
          title="No hay ninguna versión publicada"
          description="Este origen todavía no tiene ninguna plantilla. Contactá a soporte."
        />
        {confirmDialog}
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col gap-4 bg-(--color-paper) p-4">
      <EditorHeader
        publishedRow={publishedRow}
        draftExists={draftRow != null}
        editor={editor}
        changedCount={changedCount}
        errorCount={validation.errors.length}
        busy={busy}
        onBack={handleBack}
        onSaveDraft={saveDraft}
        onOpenPublish={() => setPublishOpen(true)}
      />

      <OriginTabs
        active={origin}
        dirty={dirtyByOrigin}
        onChange={changeOrigin}
      />

      {isEditing && draftRow && (
        <CardTemplateDraftNotice
          draftDefinition={draftRow.definition}
          publishedDefinition={publishedRow?.definition ?? null}
          publishedVersion={publishedRow?.version ?? null}
        />
      )}
      {!isEditing && viewedRow && (
        <CardTemplateViewingNotice
          viewedRow={viewedRow}
          publishedRow={publishedRow}
        />
      )}
      {!isEditing && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-2 text-xs">
          <p className="text-(--color-ink-faint)">
            Registro histórico de solo lectura: se puede inspeccionar, no
            editar.
          </p>
          <button
            type="button"
            onClick={() => {
              setViewMode('draft')
              setViewSelection(CARD)
            }}
            className="btn btn-ghost btn-sm"
          >
            Volver a editar el borrador
          </button>
        </div>
      )}

      {!context ? (
        <EmptyState
          icon={<AlertTriangle size={24} />}
          title="Sin cotización de referencia"
          description="Todavía no hay ninguna cotización de este origen para armar el lienzo."
        />
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-[1fr_320px]">
          <div className="flex min-h-0 flex-col gap-3">
            <CanvasToolbar
              referenceLabel="cotización de referencia más reciente"
              scale={scale}
              onScaleChange={setScale}
              width={definition.width}
              height={measuredHeight}
            />
            <div
              role="application"
              aria-label="Lienzo de la tarjeta de cotización"
              tabIndex={0}
              onKeyDown={handleKeyDown}
              className="min-h-0 flex-1 overflow-auto focus:outline-none"
            >
              <CardCanvas
                definition={definition}
                context={context}
                logoUrl={logo.dataUrl}
                selection={selection}
                onSelect={selectAddress}
                scale={scale}
                onMeasuredHeight={setMeasuredHeight}
              />
            </div>
            {layout && (
              <HiddenRowsStrip
                definition={definition}
                layout={layout}
                selection={selection}
                onSelect={selectAddress}
              />
            )}
          </div>
          <Inspector
            definition={definition}
            context={context}
            selection={selection}
            onSelect={selectAddress}
            allowedVariables={Object.keys(variables)}
            variables={variables}
            {...(canEdit ? { edit: canEdit.edit } : {})}
            versions={{
              history: rows,
              historySelectedId,
              isEditingSelected: isEditing,
              busy,
              onSelectVersion: selectVersion,
              onLoadIntoDraft: loadIntoDraft,
              onDiscardDraft: discardDraftServer,
            }}
          />
        </div>
      )}

      {confirmDialog}

      {publishedRow && draftRow && (
        <CardTemplatePublishModal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          draftId={draftRow.id}
          expectedPublishedId={publishedRow.id}
          oldDefinition={publishedRow.definition}
          newDefinition={draftRow.definition}
          previewContext={context}
          onPublish={onPublish}
          onDone={() => {
            setPublishOpen(false)
            resetOrigin(origin, draftRow.definition)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
