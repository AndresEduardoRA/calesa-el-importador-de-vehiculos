'use client'

import { toast } from 'sonner'
import { Copy, ExternalLink } from 'lucide-react'

/**
 * Chip `/u/{handle}` con copiar + link "Ver perfil público". Apunta a
 * `{siteUrl}/u/{handle}` como en el prototipo, pero esa ruta pública todavía
 * no existe en el proyecto (decisión explícita: no se construye acá, es una
 * feature nueva fuera de alcance) — el link puede dar 404 hasta que exista.
 */
export function HandleChip({
  handle,
  siteUrl,
}: {
  handle: string
  siteUrl: string
}) {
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
      <a
        href={`${siteUrl}/u/${handle}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-(--color-copper) hover:underline"
      >
        Ver perfil público
        <ExternalLink size={12} />
      </a>
    </div>
  )
}
