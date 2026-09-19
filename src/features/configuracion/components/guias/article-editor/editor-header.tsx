'use client'

import { ArrowLeft, Loader2 } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import type { EditorTab } from '../article-form'
import { SaveIndicator } from './save-indicator'
import { EditorMoreMenu, type EditorMenuItem } from './editor-more-menu'

const TAB_OPTIONS = [
  { value: 'escribir', label: 'Escribir' },
  { value: 'sitio', label: 'Sitio' },
] as const

const STATUS_CHIP_LABEL: Record<PublicationStatus, string> = {
  nueva: 'Borrador',
  borrador: 'Borrador',
  despublicada: 'Borrador',
  publicada: 'Publicada',
}

interface EditorHeaderProps {
  /** Título tipeado en vivo; vacío cuando todavía no se escribió nada. */
  title: string
  status: PublicationStatus
  saving: boolean
  error: string | null
  dirty: boolean
  isEditing: boolean
  onLeave: () => void
  menuItems: EditorMenuItem[]

  tab: EditorTab
  onTabChange: (tab: EditorTab) => void

  primaryLabel: string
  /** Nota visible junto al primario (p. ej. en el alta, que no puede
   * publicar de un solo paso todavía sin id) — nunca lo deshabilita: el
   * primario es siempre el `onSubmit` de siempre y nunca deja de poder
   * guardar (`guias-plan.md` §0, decisión 1). */
  primaryHint: string | null
}

/**
 * Encabezado del editor a pantalla completa: ←, kicker/título/chip,
 * indicador de guardado, pestañas Escribir/Sitio, «⋯» y el botón primario,
 * que alterna Publicar/Guardar cambios (decisión 1, `guias-plan.md` §0 y
 * §4.g). "Ajustes" (para la hoja del teléfono) nace en el commit 8.
 */
export function EditorHeader({
  title,
  status,
  saving,
  error,
  dirty,
  isEditing,
  onLeave,
  menuItems,
  tab,
  onTabChange,
  primaryLabel,
  primaryHint,
}: EditorHeaderProps) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-(--color-line) bg-(--color-paper-soft) px-4 py-3">
      <button
        type="button"
        onClick={onLeave}
        className="btn btn-ghost btn-sm shrink-0"
        title="Volver"
      >
        <ArrowLeft size={16} />
      </button>

      <div className="min-w-0 flex-1">
        <p className="kicker text-(--color-copper-ink)">Sitio web · Guías</p>
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-(--color-ink)">
            {title.trim() === '' ? 'Guía sin título' : title}
          </p>
          <span
            className={`badge shrink-0 ${status === 'publicada' ? 'badge-pine' : ''}`}
          >
            {STATUS_CHIP_LABEL[status]}
          </span>
        </div>
      </div>

      <SaveIndicator
        saving={saving}
        error={error}
        dirty={dirty}
        isEditing={isEditing}
      />

      <SegmentedControl
        options={TAB_OPTIONS}
        value={tab}
        onChange={(v) => onTabChange(v as EditorTab)}
        size="sm"
        ariaLabel="Vista del editor"
        className="shrink-0"
      />

      <EditorMoreMenu items={menuItems} />

      <button
        type="submit"
        className="btn btn-copper btn-sm shrink-0"
        disabled={saving}
      >
        {saving && <Loader2 size={14} className="animate-spin" />}
        {primaryLabel}
      </button>

      {primaryHint && !saving && (
        <span className="w-full text-xs text-(--color-ink-faint) sm:w-auto">
          {primaryHint}
        </span>
      )}
    </header>
  )
}
