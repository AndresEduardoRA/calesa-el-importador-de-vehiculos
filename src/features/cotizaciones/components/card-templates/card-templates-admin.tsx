'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { parseAsStringEnum, useQueryState } from 'nuqs'
import { toast } from 'sonner'
import { AlertTriangle } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { hasOpenModal } from '@/components/ui/modal'
import { fmtDateTime } from '@/lib/dates'
import { useLogoDataUrl } from '@/features/share/editor/hooks/use-logo-data-url'
import { OriginTabs } from '@/features/cotizaciones/components/formulas/origin-tabs'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import {
  duplicateFixedRow,
  duplicateGroup,
  duplicateItemRow,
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
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import {
  addressKey,
  parentAddress,
  resolveAddress,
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
import {
  contextMenuEntriesFor,
  type ContextMenuActionId,
} from '@/features/cotizaciones/lib/card-templates/context-menu'
import { useCardTemplateHistories } from '@/features/cotizaciones/hooks/use-card-template-editor'
import {
  CardCanvas,
  CanvasToolbar,
  ContextMenu,
  HiddenRowsStrip,
  type CanvasScale,
} from './canvas'
import { Inspector } from './inspector'
import { EditorHeader } from './editor-header'
import { CardTemplateDraftNotice } from './card-template-draft-notice'
import { CardTemplateViewingNotice } from './card-template-viewing-notice'
import { CardTemplatePublishModal } from './card-template-publish-modal'
import { ShortcutsHelp } from './shortcuts-help'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'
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
  usageBySource,
  variablesBySource,
  onSaveDraft,
  onPublish,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  history: Record<ImportSource, CardTemplateVersionHistoryRow[]>
  previewContexts: Record<ImportSource, CardContext | null>
  usageBySource: Record<ImportSource, CardTemplateUsage>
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

  // Escribir en el lugar (§4.e, commit 8 de §14): controlado acá, no en el
  // lienzo — cada tecla ya mutó la definición real (`canEdit.edit`, más
  // abajo), así que `writingAddress` sólo dice DÓNDE mostrar el
  // `<textarea>`. `writingPushedRef` distingue "no se tocó nada" (Escape
  // cierra sin más) de "esta sesión ya coalesció un paso" (Escape lo
  // deshace entero, §5: "sin dejar rastro en el historial").
  const [writingAddress, setWritingAddress] = useState<NodeAddress | null>(null)
  const writingPushedRef = useRef(false)
  const [contextMenu, setContextMenu] = useState<{
    address: NodeAddress
    x: number
    y: number
  } | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const canvasRef = useRef<HTMLDivElement>(null)

  // Arrastrar ⠿/borde de columna (§4.f, commit 9 de §14): mientras dura el
  // gesto, el lienzo dibuja `dragPreview` en vez de la definición
  // comprometida — nunca entra al historial (§5: "no gasta paso" hasta
  // soltar). `dragAnnouncement` es la región `aria-live` del gesto, mismo
  // patrón que `use-flow-drag-group.ts`.
  const [dragPreview, setDragPreview] = useState<QuoteCardDefinition | null>(
    null,
  )
  const [dragAnnouncement, setDragAnnouncement] = useState('')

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
  const usage = usageBySource[origin]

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

  // ── Mover / eliminar / duplicar — compartidas por el teclado (§6) Y por
  // el menú contextual (§4.d, commit 8 de §14): reciben la dirección como
  // parámetro (no leen `selection`) porque en una celda de ítem el menú
  // agrupa las acciones de SU FILA bajo «Fila «GRUA»» — un clic ahí mueve
  // la fila, no la celda que abrió el menú. ────────────────────────────────

  function performMove(address: NodeAddress, dir: 'up' | 'down', times = 1) {
    if (!canEdit) {
      return
    }
    const rowAddr = address.kind === 'group' ? address : rowAddressOf(address)
    if (!rowAddr) {
      return
    }
    if (rowAddr.kind === 'fixed-row') {
      const { section, rowId } = rowAddr
      canEdit.edit(
        (d) =>
          repeatMove(d, times, (cur) => moveFixedRow(cur, section, rowId, dir)),
        { label: 'mover fila' },
      )
    } else if (rowAddr.kind === 'item-row') {
      const { groupId, rowId } = rowAddr
      canEdit.edit(
        (d) =>
          repeatMove(d, times, (cur) => moveItemRow(cur, groupId, rowId, dir)),
        { label: 'mover fila' },
      )
    } else if (rowAddr.kind === 'group') {
      const { groupId } = rowAddr
      canEdit.edit(
        (d) => repeatMove(d, times, (cur) => moveGroup(cur, groupId, dir)),
        { label: 'mover grupo' },
      )
    }
  }

  function performDelete(address: NodeAddress) {
    if (!canEdit || !definition) {
      return
    }
    if (address.kind === 'fixed-row') {
      const { section, rowId } = address
      canEdit.edit((d) => removeFixedRow(d, section, rowId), {
        label: 'eliminar fila',
        selection: parentAddress(address) ?? CARD,
      })
    } else if (address.kind === 'item-row') {
      const { groupId, rowId } = address
      canEdit.edit((d) => removeItemRow(d, groupId, rowId), {
        label: 'eliminar fila',
        selection: parentAddress(address) ?? CARD,
      })
    } else if (address.kind === 'group') {
      canEdit.edit((d) => removeGroup(d, address.groupId), {
        label: 'eliminar grupo',
        selection: CARD,
      })
    } else if (address.kind === 'column') {
      const columns = definition.columns
      const idx = columns.findIndex((c) => c.id === address.columnId)
      const isLast = idx === columns.length - 1
      const neighbor = isLast ? columns[idx - 1] : columns[idx + 1]
      if (neighbor && columns.length > 1) {
        canEdit.edit(
          (d) => removeColumnFromDefinition(d, address.columnId, neighbor.id),
          { label: 'quitar columna', selection: CARD },
        )
      }
    } else if (
      address.kind === 'fixed-cell' ||
      address.kind === 'item-cell' ||
      address.kind === 'group-aside' ||
      address.kind === 'totals-aside'
    ) {
      canEdit.edit((d) => setCellContentAt(d, address, { kind: 'blank' }), {
        label: 'vaciar celda',
      })
    }
  }

  function performDuplicate(address: NodeAddress) {
    if (!canEdit || !definition) {
      return
    }
    // Igual que `performMove` (§6: "desde una celda, mueve/duplica su
    // fila"): `Ctrl/⌘+D` con una celda seleccionada duplica SU fila, no
    // ofrece nada — la celda no es duplicable sola.
    const target =
      address.kind === 'group' ? address : (rowAddressOf(address) ?? address)
    if (target.kind === 'fixed-row') {
      const { section, rowId } = target
      const rows =
        section === 'totals' ? definition.totals.rows : definition[section]
      const id = uniqueSlug(rowId, new Set(rows.map((r) => r.id)))
      canEdit.edit((d) => duplicateFixedRow(d, section, rowId), {
        label: 'duplicar fila',
        selection: { kind: 'fixed-row', section, rowId: id },
      })
    } else if (target.kind === 'item-row') {
      const { groupId, rowId } = target
      const group = definition.groups.find((g) => g.id === groupId)
      const id = uniqueSlug(rowId, new Set(group?.rows.map((r) => r.id) ?? []))
      canEdit.edit((d) => duplicateItemRow(d, groupId, rowId), {
        label: 'duplicar fila',
        selection: { kind: 'item-row', groupId, rowId: id },
      })
    } else if (target.kind === 'group') {
      const id = uniqueSlug(
        target.groupId,
        new Set(definition.groups.map((g) => g.id)),
      )
      canEdit.edit((d) => duplicateGroup(d, target.groupId), {
        label: 'duplicar grupo',
        selection: { kind: 'group', groupId: id },
      })
    }
  }

  // ── Escribir en el lugar (§4.e, commit 8 de §14) ──────────────────────
  //
  // Controlado acá, no en el lienzo: cada tecla ya escribió en la
  // definición real (abajo, `changeWritingText`), así que la tarjeta se
  // actualiza en vivo y `writingAddress` sólo dice DÓNDE mostrar el
  // `<textarea>`. Una sesión completa coalesce en UN paso de historial
  // (§5); `Escape` la deshace ENTERA (`writingPushedRef`), no vacía
  // el campo — "sin dejar rastro" es que `past` quede exactamente como
  // antes de tocar la primera tecla, no un paso más que deshacer.

  function closeWriting() {
    setWritingAddress(null)
    writingPushedRef.current = false
  }

  function contentOfCell(address: NodeAddress) {
    if (!definition) {
      return undefined
    }
    const node = resolveAddress(definition, address)
    if (!node) {
      return undefined
    }
    if (
      node.kind === 'item-cell' ||
      node.kind === 'fixed-cell' ||
      node.kind === 'group-aside' ||
      node.kind === 'totals-aside'
    ) {
      return node.cell.content
    }
    return undefined
  }

  function openWriting(address: NodeAddress) {
    if (!canEdit) {
      return
    }
    if (contentOfCell(address)?.kind !== 'text') {
      return
    }
    selectAddress(address)
    writingPushedRef.current = false
    setWritingAddress(address)
  }

  function writingValue(): string {
    const content = writingAddress ? contentOfCell(writingAddress) : undefined
    return content?.kind === 'text' ? content.text : ''
  }

  function changeWritingText(text: string) {
    if (!writingAddress || !canEdit) {
      return
    }
    writingPushedRef.current = true
    canEdit.edit(
      (d) => setCellContentAt(d, writingAddress, { kind: 'text', text }),
      {
        label: 'escribir',
        coalesceKey: `text:${addressKey(writingAddress)}`,
      },
    )
  }

  function confirmWriting() {
    closeWriting()
  }

  function cancelWriting() {
    if (writingPushedRef.current) {
      canEdit?.undo()
    }
    closeWriting()
  }

  function tabWriting(direction: 'next' | 'previous') {
    const current = writingAddress
    confirmWriting()
    if (!current || !layout) {
      return
    }
    const next = moveCellSpatially(
      layout,
      current,
      direction === 'next' ? 'right' : 'left',
    )
    if (next) {
      selectAddress(next)
    }
  }

  // ── Menú contextual (§4.d, commit 8 de §14) ───────────────────────────

  function closeContextMenu() {
    setContextMenu(null)
    // §4.d: "Escape cierra y devuelve el foco al lienzo".
    canvasRef.current?.focus()
  }

  function openContextMenuAt(address: NodeAddress, x: number, y: number) {
    if (!canEdit) {
      return
    }
    selectAddress(address)
    setContextMenu({
      address,
      x: Math.min(x, window.innerWidth - 220),
      y: Math.min(y, window.innerHeight - 40),
    })
  }

  function openContextMenuForSelection() {
    if (!canEdit) {
      return
    }
    const el = canvasRef.current?.querySelector<HTMLElement>(
      `[data-address-key="${addressKey(selection)}"]`,
    )
    const rect = el?.getBoundingClientRect()
    openContextMenuAt(selection, rect?.left ?? 200, rect?.bottom ?? 200)
  }

  function runContextMenuAction(id: ContextMenuActionId, address: NodeAddress) {
    if (id === 'write') {
      openWriting(address)
      return
    }
    if (id === 'move-up') {
      performMove(address, 'up')
      return
    }
    if (id === 'move-down') {
      performMove(address, 'down')
      return
    }
    if (id === 'duplicate') {
      performDuplicate(address)
      return
    }
    if (id === 'delete') {
      performDelete(address)
    }
  }

  // ── Arrastrar (§4.f, commit 9 de §14) ─────────────────────────────────
  //
  // `RowGutter`/`ColumnRuler` ya devuelven la definición FINAL calculada
  // (splice puro, `groups.ts`/`edit-ops.ts`) — acá sólo se compromete de
  // una vez, igual que `write`: `edit(() => next, …)` en vez de mutar `d`,
  // porque durante un gesto síncrono no hay forma de que otra cosa haya
  // cambiado la definición entre medio.

  function commitDrag(next: QuoteCardDefinition, moved: NodeAddress) {
    if (!canEdit) {
      return
    }
    canEdit.edit(() => next, { label: 'arrastrar', selection: moved })
  }

  function commitColumnResize(columnId: string, deltaPx: number) {
    if (!canEdit) {
      return
    }
    canEdit.edit((d) => resizeColumn(d, columnId, deltaPx), {
      label: 'ancho de columna',
    })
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
      hasOpenModal(),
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
    if (action.type === 'help') {
      e.preventDefault()
      setHelpOpen(true)
      return
    }

    // Todo lo demás muta o abre un editor: sólo corre sobre el borrador —
    // nunca viendo una versión archivada o publicada (§10 caso 6).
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
      performMove(selection, dir, times)
      return
    }
    if (action.type === 'delete') {
      e.preventDefault()
      performDelete(selection)
      return
    }
    if (action.type === 'duplicate') {
      e.preventDefault()
      performDuplicate(selection)
      return
    }
    if (action.type === 'write') {
      e.preventDefault()
      openWriting(selection)
      return
    }
    if (action.type === 'context-menu') {
      e.preventDefault()
      openContextMenuForSelection()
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
        usage={usage}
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
          usage={usage}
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
              ref={canvasRef}
              role="application"
              aria-label="Lienzo de la tarjeta de cotización"
              tabIndex={0}
              onKeyDown={handleKeyDown}
              className="min-h-0 flex-1 overflow-auto focus:outline-none"
            >
              <CardCanvas
                definition={dragPreview ?? definition}
                context={context}
                logoUrl={logo.dataUrl}
                selection={selection}
                onSelect={selectAddress}
                scale={scale}
                onMeasuredHeight={setMeasuredHeight}
                {...(canEdit
                  ? {
                      onDoubleClick: openWriting,
                      onContextMenu: openContextMenuAt,
                      writingAddress,
                      writingValue: writingValue(),
                      onWritingChange: changeWritingText,
                      onWritingConfirm: confirmWriting,
                      onWritingCancel: cancelWriting,
                      onWritingTab: tabWriting,
                      onPreviewDefinition: setDragPreview,
                      onCommitDefinition: commitDrag,
                      onResizeColumn: commitColumnResize,
                      announceDrag: setDragAnnouncement,
                    }
                  : {})}
              />
            </div>
            <p aria-live="polite" data-drag-announcer className="sr-only">
              {dragAnnouncement}
            </p>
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
            {...(canEdit ? { edit: canEdit.edit, onWrite: openWriting } : {})}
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

      {contextMenu && definition && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextMenuEntriesFor(definition, contextMenu.address)}
          onAction={runContextMenuAction}
          onClose={closeContextMenu}
        />
      )}

      <ShortcutsHelp open={helpOpen} onClose={() => setHelpOpen(false)} />

      {publishedRow && draftRow && (
        <CardTemplatePublishModal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          draftId={draftRow.id}
          expectedPublishedId={publishedRow.id}
          oldDefinition={publishedRow.definition}
          oldVersion={publishedRow.version}
          newDefinition={draftRow.definition}
          previewContext={context}
          originLabel={ORIGIN_LABEL[origin]}
          usage={usage}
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
