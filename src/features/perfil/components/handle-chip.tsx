'use client'

import { toast } from 'sonner'
import { Copy } from 'lucide-react'

/**
 * Chip `/u/{handle}` con botón de copiar. No es un link: la ruta pública
 * `/u/[handle]` no existe en el proyecto (decisión explícita, fuera de
 * alcance) — se muestra el handle como referencia rápida y copiable, sin
 * apuntar a nada que pueda dar 404.
 */
export function HandleChip({ handle }: { handle: string }) {
  async function copyHandle() {
    try {
      await navigator.clipboard.writeText(`/u/${handle}`)
      toast.success('Copiado')
    } catch {
      toast.error('No se pudo copiar')
    }
  }

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={copyHandle}
        className="inline-flex items-center gap-1.5 rounded-lg bg-(--color-surface-2) px-2.5 py-1 font-mono text-[11.5px] text-(--color-ink-soft) hover:text-(--color-ink)"
      >
        /u/{handle}
        <Copy size={11} className="text-(--color-ink-faint)" />
      </button>
    </div>
  )
}
