'use client'

import { ArrowLeft, Loader2 } from 'lucide-react'

interface EditorHeaderProps {
  /** Título tipeado en vivo; vacío cuando todavía no se escribió nada. */
  title: string
  saving: boolean
  onLeave: () => void
}

/**
 * Encabezado del editor a pantalla completa: reemplaza a `PageHeader` acá.
 * Por ahora solo ← + kicker/título + Guardar (`guias-plan.md` §3.a, fila
 * «Encabezado»); el chip de estado, el indicador de guardado, las pestañas
 * Escribir/Sitio y el menú «⋯» nacen en un commit aparte (§8, commit 6).
 */
export function EditorHeader({ title, saving, onLeave }: EditorHeaderProps) {
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-(--color-line) bg-(--color-paper-soft) px-4 py-3">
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
        <p className="truncate text-sm font-medium text-(--color-ink)">
          {title.trim() === '' ? 'Guía sin título' : title}
        </p>
      </div>
      <button
        type="submit"
        className="btn btn-copper btn-sm shrink-0"
        disabled={saving}
      >
        {saving && <Loader2 size={14} className="animate-spin" />}
        Guardar
      </button>
    </header>
  )
}
