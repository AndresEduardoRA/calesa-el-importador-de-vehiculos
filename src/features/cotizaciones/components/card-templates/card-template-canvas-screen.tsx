'use client'

import { useState } from 'react'
import { parseAsStringEnum, useQueryState } from 'nuqs'
import { toast } from 'sonner'
import { EmptyState } from '@/components/ui/ui'
import { BackLink } from '@/components/ui/back-link'
import { AlertTriangle } from 'lucide-react'
import { useLogoDataUrl } from '@/features/share/editor/hooks/use-logo-data-url'
import { OriginTabs } from '@/features/cotizaciones/components/formulas/origin-tabs'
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
  type CardEditorAction,
} from '@/features/cotizaciones/lib/card-templates/keyboard'
import {
  CardCanvas,
  CanvasToolbar,
  HiddenRowsStrip,
  type CanvasScale,
} from './canvas'
import { Inspector } from './inspector'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type { CardContext } from '@/features/share/quote-card-definition'
import type { ImportSource } from '@/types/database'

const CARD: NodeAddress = { kind: 'card' }

const MUTATING_ACTIONS: ReadonlySet<CardEditorAction['type']> = new Set([
  'write',
  'select-row',
  'select-column',
  'move',
  'resize',
  'delete',
  'duplicate',
  'context-menu',
  'undo',
  'redo',
  'save',
])

/**
 * El lienzo de plantillas EN SOLO LECTURA (docs/rediseno/
 * plantillas-tarjeta-plan.md, commit 5 de §14): el mismo `QuoteCard` que
 * produce el PNG, con la capa de selección y el inspector encima. Nada
 * escribe todavía — los atajos que mutan sólo avisan que este lienzo es de
 * solo lectura (§10 caso 6).
 *
 * `CardTemplatesAdmin` (la pantalla real) sigue siendo la única que edita:
 * este componente vive en una ruta sin enlaces, para poder construir la
 * selección y el inspector sin arriesgar la pantalla de hoy.
 */
export function CardTemplateCanvasScreen({
  history,
  previewContexts,
  variablesBySource,
}: {
  history: Record<ImportSource, CardTemplateVersionHistoryRow[]>
  previewContexts: Record<ImportSource, CardContext | null>
  variablesBySource: Record<ImportSource, Record<string, CardVariableMeta>>
}) {
  const [origin, setOrigin] = useQueryState(
    'origen',
    parseAsStringEnum<ImportSource>(['usa', 'china', 'office'])
      .withDefault('usa')
      .withOptions({ shallow: true, history: 'replace' }),
  )
  const [selection, setSelection] = useState<NodeAddress>(CARD)
  const [scale, setScale] = useState<CanvasScale>('fit')
  const [measuredHeight, setMeasuredHeight] = useState(0)
  const logo = useLogoDataUrl()

  function changeOrigin(next: ImportSource) {
    setOrigin(next)
    setSelection(CARD)
  }

  const rows = history[origin]
  const draftRow = rows.find((r) => r.status === 'draft') ?? null
  const publishedRow = rows.find((r) => r.status === 'published') ?? null
  const definition = (draftRow ?? publishedRow)?.definition
  const context = previewContexts[origin]
  const variables = variablesBySource[origin]

  const layout = definition ? layoutOf(definition, context ?? {}) : null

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

    if (MUTATING_ACTIONS.has(action.type)) {
      e.preventDefault()
      toast('Este lienzo es de solo lectura todavía: no se puede editar acá.')
      return
    }

    if (action.type === 'escape') {
      const parent = parentAddress(selection)
      if (parent) {
        e.preventDefault()
        setSelection(parent)
      }
      return
    }

    if (action.type === 'enter') {
      const next = enterAddress(definition, layout, selection)
      if (next) {
        e.preventDefault()
        setSelection(next)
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
        setSelection(next)
      }
    }
  }

  return (
    <div className="flex h-dvh flex-col gap-4 bg-(--color-paper) p-4">
      <header className="space-y-3">
        <BackLink href="/configuracion/cotizacion" label="Cotización" />
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="kicker">Configuración · Cotización</p>
            <h1 className="text-xl font-bold text-(--color-ink)">
              Plantillas de la tarjeta — lienzo (solo lectura)
            </h1>
          </div>
          {publishedRow && (
            <span className="badge badge-pine">
              v{publishedRow.version} publicada
            </span>
          )}
        </div>
        <OriginTabs active={origin} dirty={{}} onChange={changeOrigin} />
      </header>

      {!definition ? (
        <EmptyState
          icon={<AlertTriangle size={24} />}
          title="No hay ninguna versión publicada"
          description="Este origen todavía no tiene ninguna plantilla. Contactá a soporte."
        />
      ) : !context ? (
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
                onSelect={setSelection}
                scale={scale}
                onMeasuredHeight={setMeasuredHeight}
              />
            </div>
            {layout && (
              <HiddenRowsStrip
                definition={definition}
                layout={layout}
                selection={selection}
                onSelect={setSelection}
              />
            )}
          </div>
          <Inspector
            definition={definition}
            context={context}
            selection={selection}
            onSelect={setSelection}
            allowedVariables={Object.keys(variables)}
            variables={variables}
          />
        </div>
      )}
    </div>
  )
}
