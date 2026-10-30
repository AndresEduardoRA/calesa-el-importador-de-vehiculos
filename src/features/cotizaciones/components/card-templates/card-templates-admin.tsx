'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { parseAsStringEnum, useQueryState } from 'nuqs'
import { toast } from 'sonner'
import { AlertTriangle } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { hasOpenModal } from '@/components/ui/modal'
import { Drawer } from '@/components/ui/drawer'
import { fmtDateTime } from '@/lib/dates'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useLogoDataUrl } from '@/features/share/editor/hooks/use-logo-data-url'
import { OriginTabs } from '@/features/cotizaciones/components/formulas/origin-tabs'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import { draftDigest } from '@/features/cotizaciones/lib/card-templates/draft-digest'
import { diagnoseCardDefinition } from '@/features/cotizaciones/lib/card-templates/editor-diagnostics'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import {
  addFixedRow,
  addGroupWithLabel,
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
import { StructureOutline } from './structure-outline'
import { CardTemplateDraftNotice } from './card-template-draft-notice'
import { CardTemplateViewingNotice } from './card-template-viewing-notice'
import { CardTemplatePublishModal } from './card-template-publish-modal'
import { ShortcutsHelp } from './shortcuts-help'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'
import type { ExpectedDraft } from '@/features/configuracion/actions/card-template-actions'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import {
  CARD_TEMPLATE_SOURCES,
  type CardTemplateSource,
} from '@/features/cotizaciones/lib/card-templates/card-template-source'

type SaveDraftResult = { error: string } | { ok: true; draftId: string }
type PublishResult = { error: string } | { ok: true; version: number }

const CARD: NodeAddress = { kind: 'card' }
const ORIGINS = CARD_TEMPLATE_SOURCES
const ORIGIN_LABEL: Record<CardTemplateSource, string> = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
  dealer: 'Compra directa USA',
}

/** Mensaje de la action que dice "esto lo cambió otra pestaña" (decisión 4,
 *  §7.c) — distinto del que ya existía para "la PUBLICADA cambió" (ese dice
 *  "abriste este borrador", sin "pestaña"): así la UI sabe cuándo ofrecer
 *  "Guardar igual" en vez de sólo un toast. */
function isDraftConflict(message: string): boolean {
  return message.includes('esta pestaña') || message.includes('ya no existe')
}

const CROSS_TAB_CHANNEL = 'ip:card-templates'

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
  previewIsSample,
  usageBySource,
  variablesBySource,
  onSaveDraft,
  onPublish,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  history: Record<CardTemplateSource, CardTemplateVersionHistoryRow[]>
  previewContexts: Record<CardTemplateSource, CardContext>
  /** §10 caso 8: `true` cuando el origen todavía no tiene ninguna
   *  cotización y `previewContexts[origen]` es una muestra armada del
   *  catálogo (`sample-context.ts`), no una cotización real. */
  previewIsSample: Record<CardTemplateSource, boolean>
  usageBySource: Record<CardTemplateSource, CardTemplateUsage>
  variablesBySource: Record<
    CardTemplateSource,
    Record<string, CardVariableMeta>
  >
  onSaveDraft: (
    source: CardTemplateSource,
    definition: QuoteCardDefinition,
    expectedPublishedId: string,
    label?: string,
    note?: string,
    expectedDraft?: ExpectedDraft,
  ) => Promise<SaveDraftResult>
  onPublish: (
    draftId: string,
    expectedPublishedId: string,
    note: string,
  ) => Promise<PublishResult>
  onLoadIntoDraft: (
    targetVersionId: string,
    expectedPublishedId: string,
    expectedDraft?: ExpectedDraft,
  ) => Promise<SaveDraftResult>
  onDiscardDraft: (
    draftId: string,
    expectedPublishedId: string,
    expectedDraft?: ExpectedDraft,
  ) => Promise<{ error: string } | { ok: true }>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const logo = useLogoDataUrl()

  // Teléfono a 390 px (§8, commit 12 de §14). El corte es `lg` (1024), el de
  // `FilterShell` — no los 900 del mockup (decisión 12 de §12 del plan).
  // `serverValue: true` porque esta pantalla nunca se sirve estática (el
  // `(editor)/…/plantillas/page.tsx` es `force-dynamic`): asumir escritorio
  // en el primer render evita un parpadeo del layout ancho→angosto en el
  // caso común, y el layout se corrige solo apenas el media query resuelve.
  const isDesktop = useMediaQuery('(min-width: 1024px)', true)
  // La hoja inferior del inspector (Drawer, §8): se abre sola al seleccionar
  // algo por debajo de `lg` — es el único lugar del frente donde el layout
  // depende de JS y no sólo de CSS, porque el lienzo calcula geometría en
  // píxeles (§4.a) y no hay forma de que un media query se la cambie solo.
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false)

  const [origin, setOrigin] = useQueryState(
    'origen',
    parseAsStringEnum<CardTemplateSource>([...CARD_TEMPLATE_SOURCES])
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

  // §10 caso 5: qué celdas desbordan su `<td>` ahora mismo — lo mide
  // `CardCanvas` después de cada render; acá sólo se guarda para pasárselo
  // al inspector de la celda seleccionada.
  const [overflow, setOverflow] = useState<Map<string, number>>(new Map())

  const baseDefinitions: Partial<
    Record<CardTemplateSource, QuoteCardDefinition>
  > = Object.fromEntries(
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

  // Dos pestañas sobre la misma plantilla (§7.c, commit 11 de §14): el
  // aviso TEMPRANO — sin esperar a que este admin intente guardar. Cada
  // pestaña posta acá apenas guarda/publica/carga/descarta con éxito; las
  // demás, si están mirando ESE origen, prenden la banda. `pendingReloadRef`
  // es la otra mitad de "Recargar": pide `router.refresh()` y, cuando el
  // nuevo `history` llega (el efecto de abajo), recién ahí resetea el
  // historial local — antes de eso el admin seguiría viendo lo viejo.
  const [crossTabAlert, setCrossTabAlert] = useState<
    Partial<Record<CardTemplateSource, boolean>>
  >({})
  const broadcastRef = useRef<BroadcastChannel | null>(null)
  const pendingReloadRef = useRef<Set<CardTemplateSource>>(new Set())

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      return
    }
    const channel = new BroadcastChannel(CROSS_TAB_CHANNEL)
    channel.onmessage = (
      event: MessageEvent<{ source?: CardTemplateSource }>,
    ) => {
      const source = event.data?.source
      if (source) {
        setCrossTabAlert((prev) => ({ ...prev, [source]: true }))
      }
    }
    broadcastRef.current = channel
    return () => {
      channel.close()
      broadcastRef.current = null
    }
  }, [])

  function announceCrossTabChange(source: CardTemplateSource) {
    broadcastRef.current?.postMessage({ source })
  }

  // Cuando `history` trae datos nuevos del servidor (después de un
  // `router.refresh()` pedido por "Recargar"), recién ahí se resetea el
  // historial local del origen pendiente — no antes, porque hasta ese
  // momento `history` sigue siendo la foto vieja.
  useEffect(() => {
    if (pendingReloadRef.current.size === 0) {
      return
    }
    for (const source of [...pendingReloadRef.current]) {
      const latest = history[source].find(
        (r) => r.status === 'draft' || r.status === 'published',
      )
      if (latest) {
        resetOrigin(source, latest.definition as QuoteCardDefinition)
      }
      pendingReloadRef.current.delete(source)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history])

  const rows = history[origin]
  const publishedRow = rows.find((r) => r.status === 'published') ?? null
  const draftRow = rows.find((r) => r.status === 'draft') ?? null
  const editor = editors[origin]
  const baseDefinition = baseDefinitions[origin]

  // Ver una versión que no es el borrador (§4.g, §10 caso 6): estado propio
  // por origen, se resetea a "editando el borrador" al cambiar de pestaña —
  // mismo patrón de "computar durante el render" que ya usaba esta pantalla.
  const [viewOrigin, setViewOrigin] = useState<CardTemplateSource>(origin)
  const [viewMode, setViewMode] = useState<string>('draft')
  const [viewSelection, setViewSelection] = useState<NodeAddress>(CARD)
  if (viewOrigin !== origin) {
    setViewOrigin(origin)
    setViewMode('draft')
    setViewSelection(CARD)
  }

  // §10 caso 6, hallazgo de la verificación a mano: clic en «Ver esta
  // versión» (dentro del inspector, columna derecha) — el foco que el
  // navegador mueve al botón hace `scroll-into-view` sobre el ancestro
  // `overflow` más cercano que encuentra, y ESE resulta ser el `<div
  // className="grid ...">` que envuelve lienzo + inspector (`overflow-
  // hidden` igual cuenta como contenedor de scroll para el navegador,
  // aunque no muestre barra). Con su `scrollTop` en un valor grande, la
  // tarjeta —ahora más baja/angosta porque `compact` apaga la regla y el
  // gutter, §4.a— queda empujada fuera de la vista. Se repone en cada
  // ancestro con scroll propio, acotado a unos pocos niveles (la mesa de
  // `CardCanvas` y el `<div className="grid …">`, no el shell de la
  // pantalla completa) para no tocar un scroll del usuario más arriba.
  useLayoutEffect(() => {
    let el: HTMLElement | null = canvasRef.current
    for (let i = 0; i < 4 && el; i++) {
      if (el.scrollTop !== 0 || el.scrollLeft !== 0) {
        el.scrollTo({ top: 0, left: 0 })
      }
      el = el.parentElement
    }
  }, [viewMode])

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
  // §10 caso 1: "sin filas" no es un error de `validateCardDefinition` (nada
  // en SQL/TS lo exige) — es el único diagnóstico propio del editor que
  // bloquea Publicar, y sólo Publicar: guardar el borrador sigue permitido.
  const editorDiagnostics = definition
    ? diagnoseCardDefinition(definition, Object.keys(variables))
    : []
  const publishBlockedReason = editorDiagnostics.find(
    (d) => d.blocksPublish,
  )?.message
  // §10 caso 1: la mesa no dibuja una `<table>` vacía — un estado propio,
  // con las dos altas que sacan a la plantilla de "sin filas".
  const isEmptyTemplate = editorDiagnostics.some((d) => d.id === 'no-rows')
  // §10 caso 2(a)(c): "un elemento fuera del lienzo" — la capa marca esas
  // celdas puntuales con un contorno, además de aparecer en Resumen ›
  // Validación (que ya lista TODOS los diagnósticos, clicables).
  const invalidAddresses = new Set(
    editorDiagnostics
      .filter(
        (d) =>
          d.id.startsWith('dangling-span:') ||
          d.id.startsWith('orphan-item-cell:'),
      )
      .map((d) => (d.address ? addressKey(d.address) : null))
      .filter((k): k is string => k != null),
  )
  const changedCount =
    editor && baseDefinition
      ? diffCardDefinition(baseDefinition, editor.definition).length
      : 0
  const context = previewContexts[origin]
  const layout = definition && context ? layoutOf(definition, context) : null
  const usage = usageBySource[origin]

  const dirtyByOrigin: Partial<Record<CardTemplateSource, boolean>> =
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

  function changeOrigin(next: CardTemplateSource) {
    setOrigin(next)
  }

  function selectAddress(address: NodeAddress) {
    if (isEditing) {
      editor?.select(address)
    } else {
      setViewSelection(address)
    }
    // §8: "abrir la hoja al seleccionar" — el flag no distingue viewport (el
    // `open` del Drawer de abajo sí, con `&& !isDesktop`), así que no importa
    // si esto corre en escritorio: ahí el Drawer nunca se monta visible.
    setMobileSheetOpen(true)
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

  // §7.c (commit 11 de §14): la huella del borrador con la que ESTA pestaña
  // abrió el editor — se recalcula en cada intento, nunca se cachea, porque
  // el punto es detectar si el servidor cambió DESPUÉS de la última vez que
  // esta pestaña lo leyó (guardar exitoso, `router.refresh()`, o un
  // "Recargar" de la banda cruzada).
  async function expectedDraftSnapshot(force = false): Promise<ExpectedDraft> {
    return {
      id: draftRow?.id ?? null,
      digest: draftRow ? await draftDigest(draftRow.definition) : null,
      force,
    }
  }

  /** Si la action dice "esto lo cambió otra pestaña" (`isDraftConflict`),
   *  ofrece "Guardar igual" — confirmado, como cualquier otra operación que
   *  pisa trabajo ajeno en esta pantalla — en vez de sólo un toast que deja
   *  al admin sin salida. `retry` repite la MISMA operación con `force: true`. */
  async function offerForceRetry(
    error: string,
    retry: () => Promise<void>,
  ): Promise<void> {
    if (!isDraftConflict(error)) {
      toast.error(error)
      return
    }
    const ok = await confirm(error, {
      title: 'El borrador cambió',
      confirmLabel: 'Guardar igual',
    })
    if (ok) {
      await retry()
    }
  }

  async function saveDraft(force = false) {
    if (!editor || !publishedRow) {
      return
    }
    setBusy(true)
    const expectedDraft = await expectedDraftSnapshot(force)
    const res = await onSaveDraft(
      origin,
      editor.definition,
      publishedRow.id,
      undefined,
      undefined,
      expectedDraft,
    )
    setBusy(false)
    if ('error' in res) {
      await offerForceRetry(res.error, () => saveDraft(true))
      return
    }
    editor.markSaved()
    toast.success('Borrador guardado')
    setCrossTabAlert((prev) => ({ ...prev, [origin]: false }))
    announceCrossTabChange(origin)
  }

  async function loadIntoDraft(
    row: CardTemplateVersionHistoryRow,
    force = false,
  ) {
    if (!publishedRow) {
      return
    }
    if (!force && (draftRow || editor?.hasUnsavedChanges)) {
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
    setBusy(true)
    const expectedDraft = await expectedDraftSnapshot(force)
    const res = await onLoadIntoDraft(row.id, publishedRow.id, expectedDraft)
    setBusy(false)
    if ('error' in res) {
      await offerForceRetry(res.error, () => loadIntoDraft(row, true))
      return
    }
    resetOrigin(origin, row.definition)
    setViewMode('draft')
    setViewSelection(CARD)
    toast.success(`Cargada la v${row.version} en el borrador`)
    setCrossTabAlert((prev) => ({ ...prev, [origin]: false }))
    announceCrossTabChange(origin)
  }

  async function discardDraftServer(
    row: CardTemplateVersionHistoryRow,
    force = false,
  ) {
    if (!publishedRow) {
      return
    }
    if (!force) {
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
    }
    setBusy(true)
    const expectedDraft = await expectedDraftSnapshot(force)
    const res = await onDiscardDraft(row.id, publishedRow.id, expectedDraft)
    setBusy(false)
    if ('error' in res) {
      await offerForceRetry(res.error, () => discardDraftServer(row, true))
      return
    }
    resetOrigin(origin, publishedRow.definition)
    setViewMode('draft')
    setViewSelection(CARD)
    toast.success('Borrador descartado')
    setCrossTabAlert((prev) => ({ ...prev, [origin]: false }))
    announceCrossTabChange(origin)
  }

  // §7.c: "Recargar" del aviso temprano — pierde los cambios locales de ESE
  // origen (con confirmación) y trae lo último del servidor. El reset del
  // historial ocurre en el efecto que mira `history`, cuando el
  // `router.refresh()` de acá ya trajo la foto nueva.
  async function crossTabReload(source: CardTemplateSource) {
    if (editors[source]?.hasUnsavedChanges) {
      const ok = await confirm(
        `Vas a perder los cambios sin guardar de ${ORIGIN_LABEL[source]} en esta pestaña y traer lo último guardado por la otra.`,
        { title: 'Recargar', confirmLabel: 'Recargar' },
      )
      if (!ok) {
        return
      }
    }
    pendingReloadRef.current.add(source)
    setCrossTabAlert((prev) => ({ ...prev, [source]: false }))
    router.refresh()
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
    // nunca viendo una versión archivada o publicada (§10 caso 6). El
    // atajo se intercepta igual (nunca cae al navegador, p. ej. Ctrl+S) y
    // el anuncio de §6 dice por qué no pasó nada.
    if (!canEdit) {
      e.preventDefault()
      setDragAnnouncement(
        'Solo lectura: cargá esta versión en el borrador para editarla.',
      )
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
          origins={ORIGINS}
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
        {...(publishBlockedReason ? { publishBlockedReason } : {})}
        busy={busy}
        onBack={handleBack}
        onSaveDraft={() => saveDraft()}
        onOpenPublish={() => setPublishOpen(true)}
      />

      <OriginTabs
        origins={ORIGINS}
        active={origin}
        dirty={dirtyByOrigin}
        onChange={changeOrigin}
      />

      {isEditing && crossTabAlert[origin] && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-(--color-copper)/40 bg-(--color-copper-soft) px-3 py-2.5 text-sm"
        >
          <p className="font-medium text-(--color-ink)">
            Otra pestaña guardó el borrador de {ORIGIN_LABEL[origin]}. Tus
            cambios siguen acá.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => crossTabReload(origin)}
              className="btn btn-ghost btn-sm"
            >
              Recargar
            </button>
            <button
              type="button"
              onClick={() => saveDraft(true)}
              disabled={!editor}
              className="btn btn-secondary btn-sm disabled:opacity-40"
            >
              Guardar igual
            </button>
          </div>
        </div>
      )}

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

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-[1fr_320px] lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto lg:overflow-visible">
          <CanvasToolbar
            referenceLabel={
              previewIsSample[origin]
                ? 'datos de muestra: no es una cotización real'
                : 'cotización de referencia más reciente'
            }
            isSample={previewIsSample[origin]}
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
            className="min-h-0 shrink-0 overflow-auto focus:outline-none lg:flex-1"
          >
            {isEmptyTemplate ? (
              <div className="flex min-h-60 flex-1 flex-col items-center justify-center gap-3 rounded-lg bg-(--color-paper-dim) p-6 text-center">
                <AlertTriangle size={24} className="text-(--color-ink-faint)" />
                <p className="text-sm font-medium text-(--color-ink)">
                  La tarjeta no tiene filas.
                </p>
                {canEdit && (
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm h-11 lg:h-auto"
                      onClick={() => {
                        const label = `Grupo ${definition.groups.length + 1}`
                        const id = uniqueSlug(
                          label,
                          new Set(definition.groups.map((g) => g.id)),
                        )
                        canEdit.edit((d) => addGroupWithLabel(d, label), {
                          label: '+ grupo',
                          selection: { kind: 'group', groupId: id },
                        })
                      }}
                    >
                      + Grupo
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm h-11 lg:h-auto"
                      onClick={() => {
                        canEdit.edit(
                          (d) =>
                            addFixedRow(d, 'header', {
                              afterRowId: null,
                              text: 'Nueva fila',
                            }),
                          { label: '+ fila de encabezado' },
                        )
                      }}
                    >
                      + Fila de encabezado
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <CardCanvas
                definition={dragPreview ?? definition}
                context={context}
                logoUrl={logo.dataUrl}
                selection={selection}
                onSelect={selectAddress}
                scale={scale}
                onMeasuredHeight={setMeasuredHeight}
                compact={!isDesktop || !canEdit}
                invalidAddresses={invalidAddresses}
                onOverflowChange={setOverflow}
                {...(canEdit && isDesktop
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
            )}
          </div>
          <p aria-live="polite" data-drag-announcer className="sr-only">
            {dragAnnouncement}
          </p>
          {layout && (
            <div className="hidden lg:block">
              <HiddenRowsStrip
                definition={definition}
                layout={layout}
                selection={selection}
                onSelect={selectAddress}
              />
            </div>
          )}
          <div className="lg:hidden">
            <StructureOutline
              definition={definition}
              layout={layout}
              selection={selection}
              onSelect={selectAddress}
              {...(canEdit ? { edit: canEdit.edit } : {})}
            />
          </div>
        </div>
        <div className="hidden min-h-0 lg:block lg:h-full lg:overflow-hidden">
          <Inspector
            definition={definition}
            context={context}
            selection={selection}
            onSelect={selectAddress}
            allowedVariables={Object.keys(variables)}
            variables={variables}
            overflow={overflow}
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

        <Drawer
          open={mobileSheetOpen && !isDesktop}
          onClose={() => setMobileSheetOpen(false)}
          title="Inspector"
          side="bottom"
          handle
          footer={
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              className="btn btn-copper h-11 w-full"
            >
              Listo
            </button>
          }
        >
          <Inspector
            definition={definition}
            context={context}
            selection={selection}
            onSelect={selectAddress}
            allowedVariables={Object.keys(variables)}
            variables={variables}
            overflow={overflow}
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
        </Drawer>
      </div>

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
          }}
        />
      )}
    </div>
  )
}
