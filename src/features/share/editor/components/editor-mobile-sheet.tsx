'use client'

import {
  ChevronDown,
  ChevronUp,
  Layers,
  LayoutTemplate,
  Palette,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'

export type MobilePanel =
  'anadir' | 'editar' | 'diseno' | 'capas' | 'plantillas'

const TABS: { key: MobilePanel; label: string; icon: React.ReactNode }[] = [
  { key: 'anadir', label: 'Añadir', icon: <Plus size={15} /> },
  {
    key: 'plantillas',
    label: 'Plantillas',
    icon: <LayoutTemplate size={15} />,
  },
  { key: 'editar', label: 'Editar', icon: <SlidersHorizontal size={15} /> },
  { key: 'diseno', label: 'Diseño', icon: <Palette size={15} /> },
  { key: 'capas', label: 'Capas', icon: <Layers size={15} /> },
]

/**
 * Hoja inferior con los paneles del editor, para pantallas estrechas.
 *
 * En móvil no cabe el riel + lienzo + inspector de escritorio: el lienzo se
 * queda arriba con todo el alto disponible y los paneles bajan aquí, uno cada
 * vez. Se puede plegar para dejarle la pantalla entera al lienzo, que es lo que
 * se quiere justo antes de exportar.
 *
 * Solo presentación: quién es la pestaña activa y qué panel se pinta lo decide
 * `ShareEditor`, igual que el resto de hijos.
 */
export function EditorMobileSheet({
  panel,
  onPanel,
  open,
  onToggle,
  children,
}: {
  panel: MobilePanel
  onPanel: (panel: MobilePanel) => void
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="shrink-0 border-t border-(--color-line) bg-(--color-surface)">
      <div className="flex items-stretch">
        <div className="flex min-w-0 flex-1 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                onPanel(tab.key)
                if (!open) {
                  onToggle()
                }
              }}
              className={`flex flex-1 shrink-0 flex-col items-center gap-0.5 px-3 py-2 text-xs transition-colors ${
                open && panel === tab.key
                  ? 'text-(--color-copper)'
                  : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggle}
          title={open ? 'Plegar el panel' : 'Desplegar el panel'}
          className="shrink-0 border-l border-(--color-line) px-3 text-(--color-ink-faint) hover:text-(--color-ink)"
        >
          {open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>

      {open && (
        <div className="max-h-[42dvh] overflow-y-auto border-t border-(--color-line) p-4">
          {children}
        </div>
      )}
    </div>
  )
}
