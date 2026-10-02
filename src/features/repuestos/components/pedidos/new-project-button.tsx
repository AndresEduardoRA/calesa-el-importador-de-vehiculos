'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { NewProjectModal } from './new-project-modal'

/**
 * El botón de alta de `/repuestos`. Sólo se monta con `parts.project.write`
 * (la página decide): sin la clave no hay botón, no un botón deshabilitado.
 *
 * El modal vive montado sólo mientras está abierto, así que el formulario nace
 * en blanco cada vez.
 */
export function NewProjectButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-copper btn-sm"
      >
        <Plus size={14} /> Nuevo proyecto
      </button>
      <NewProjectModal open={open} onClose={() => setOpen(false)} />
    </>
  )
}
