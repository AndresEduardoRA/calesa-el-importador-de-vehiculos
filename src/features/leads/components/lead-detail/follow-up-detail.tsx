import type { FollowUp } from '@/types/database'

/**
 * Render del detalle de un seguimiento, respetando su `detail_format`.
 *
 * Los seguimientos anteriores al editor rico siguen en `'text'` y se pintan
 * como texto plano; los nuevos son HTML ya saneado en la server action
 * (`sanitizeRichText` de `@/lib/rich-text`), así que acá solo se monta.
 *
 * Sin `'use client'` a propósito: lo usan tanto la tab Actividad del detalle
 * (Server Component) como la tab Seguimientos del drawer (cliente).
 */
export function FollowUpDetail({
  detail,
  format,
  className,
}: {
  detail: string | null
  format: FollowUp['detail_format']
  className?: string
}) {
  if (detail == null || detail.trim() === '') {
    return null
  }

  if (format === 'html') {
    return (
      <div
        className={`rich-text ${className ?? ''}`}
        dangerouslySetInnerHTML={{ __html: detail }}
      />
    )
  }

  // `whitespace-pre-line` conserva los saltos de línea que el textarea viejo
  // permitía escribir.
  return <p className={`whitespace-pre-line ${className ?? ''}`}>{detail}</p>
}
