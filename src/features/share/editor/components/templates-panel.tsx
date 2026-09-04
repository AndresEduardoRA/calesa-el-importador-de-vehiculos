'use client'

import { LayoutTemplate, Save, Square } from 'lucide-react'
import { TemplateRow } from './template-row'
import type { EditorDoc, ShareTemplate } from '../types'
import type { TemplateActionResult } from '../actions/template-actions'

/**
 * Pestaña "Plantillas" del riel: guardar el lienzo actual, los dos puntos de
 * partida "del sistema" (mismos que "Empezar de" en el panel Diseño, acá
 * presentados como pide el prototipo) y la lista de plantillas guardadas.
 */
export function TemplatesPanel({
  templates,
  currentUserId,
  onSaveClick,
  onApply,
  onRename,
  onDelete,
  onUseBaseTemplate,
  onUseBlankCanvas,
}: {
  templates: ShareTemplate[]
  currentUserId: string
  onSaveClick: () => void
  onApply: (doc: EditorDoc) => void
  onRename: (id: string, name: string) => Promise<TemplateActionResult>
  onDelete: (id: string, name: string) => Promise<TemplateActionResult>
  onUseBaseTemplate: () => void
  onUseBlankCanvas: () => void
}) {
  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onSaveClick}
        className="btn btn-copper w-full justify-center gap-2"
      >
        <Save size={15} /> Guardar como plantilla
      </button>

      <div>
        <p className="label mb-2">Del sistema</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onUseBaseTemplate}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <LayoutTemplate size={14} /> Diseño base
          </button>
          <button
            type="button"
            onClick={onUseBlankCanvas}
            className="btn btn-secondary btn-sm justify-start gap-1.5 text-xs"
          >
            <Square size={14} /> En blanco
          </button>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-1.5">
          <p className="text-xs font-semibold tracking-[0.12em] text-gray-500">
            Mis plantillas
          </p>
          <span className="font-mono text-xs text-(--color-ink-faint)">
            {templates.length}
          </span>
        </div>

        {templates.length === 0 ? (
          <p className="text-xs text-(--color-ink-faint)">
            Todavía no guardaste ninguna plantilla. Usá &ldquo;Guardar como
            plantilla&rdquo; arriba para crear la primera desde el lienzo
            actual.
          </p>
        ) : (
          <div className="space-y-1.5">
            {templates.map((template) => (
              <TemplateRow
                key={template.id}
                template={template}
                isOwner={template.ownerId === currentUserId}
                onApply={() => onApply(template.doc)}
                onRename={(name) => onRename(template.id, name)}
                onDelete={() => onDelete(template.id, template.name)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
