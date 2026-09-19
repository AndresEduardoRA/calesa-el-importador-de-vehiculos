'use client'

import { Modal } from '@/components/ui/modal'

const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: 'Flechas', does: 'Moverse por celdas, filas, grupos o columnas' },
  {
    keys: 'Shift+Espacio / Ctrl+Espacio',
    does: 'Desde una celda: su fila / su columna',
  },
  { keys: 'Enter, F2', does: 'Escribir en la celda de texto' },
  {
    keys: 'Tab / Shift+Tab',
    does: 'Confirmar y pasar a la celda siguiente/anterior',
  },
  { keys: 'Escape', does: 'Cancelar la escritura, o subir un nivel' },
  { keys: 'Alt+↑ / Alt+↓', does: 'Mover la fila o el grupo seleccionado' },
  { keys: 'Alt+Inicio / Alt+Fin', does: 'Mover al extremo' },
  {
    keys: '+ / − (con Mayús, de a 10)',
    does: 'Ancho de la columna seleccionada',
  },
  {
    keys: 'Supr / Retroceso',
    does: 'Vaciar la celda, o eliminar fila/grupo/columna',
  },
  { keys: 'Ctrl/⌘+D', does: 'Duplicar fila o grupo' },
  { keys: 'Shift+F10, tecla Menú', does: 'Menú contextual' },
  { keys: 'Ctrl/⌘+Z, Ctrl/⌘+Mayús+Z, Ctrl+Y', does: 'Deshacer, rehacer' },
  { keys: 'Ctrl/⌘+S', does: 'Guardar borrador' },
  { keys: 'Inicio / Fin', does: 'Primera/última celda de la fila' },
  {
    keys: 'Ctrl+Inicio / Ctrl+Fin',
    does: 'Primera/última celda de la tarjeta',
  },
  { keys: '?', does: 'Esta lista' },
]

/** `?` (§6, commit 8 de §14): reemplaza la línea de ayuda del mockup
 *  (`:116`) con la lista completa de atajos. */
export function ShortcutsHelp({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Atajos de teclado" size="sm">
      <dl className="space-y-2">
        {SHORTCUTS.map((s) => (
          <div
            key={s.keys}
            className="flex items-baseline justify-between gap-4 text-sm"
          >
            <dt className="shrink-0 rounded border border-(--color-line) bg-(--color-surface-2) px-1.5 py-0.5 font-mono text-xs text-(--color-ink-soft)">
              {s.keys}
            </dt>
            <dd className="text-right text-(--color-ink-soft)">{s.does}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}
