'use client'

import { ArrowLeft, Loader2 } from 'lucide-react'
import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import { SaveIndicator } from './save-indicator'
import { EditorMoreMenu, type EditorMenuItem } from './editor-more-menu'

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

  primaryLabel: string
  primaryType: 'submit' | 'button'
  primaryDisabled: boolean
  primaryDisabledReason: string | null
  primaryBusy: boolean
  onPrimaryClick?: () => void
}

/**
 * Encabezado del editor a pantalla completa: ←, kicker/título/chip,
 * indicador de guardado, «⋯» y el botón primario, que alterna
 * Publicar/Guardar cambios (decisión 1, `guias-plan.md` §0 y §4.g). Las
 * pestañas Escribir/Sitio y "Ajustes" (para la hoja del teléfono) nacen en
 * los commits 7 y 8.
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
  primaryLabel,
  primaryType,
  primaryDisabled,
  primaryDisabledReason,
  primaryBusy,
  onPrimaryClick,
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

      <EditorMoreMenu items={menuItems} />

      <button
        type={primaryType}
        onClick={primaryType === 'button' ? onPrimaryClick : undefined}
        className="btn btn-copper btn-sm shrink-0"
        disabled={primaryDisabled || saving}
        title={primaryDisabledReason ?? undefined}
      >
        {primaryBusy && <Loader2 size={14} className="animate-spin" />}
        {primaryLabel}
      </button>

      {primaryDisabledReason && !primaryBusy && (
        <span className="w-full text-xs text-(--color-ink-faint) sm:w-auto">
          {primaryDisabledReason}
        </span>
      )}
    </header>
  )
}
