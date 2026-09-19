import { fmtDate, fmtDateTime } from '@/lib/dates'

interface FileStatusSectionProps {
  wordCount: number
  minutes: number
  updatedAt: string | null
  publishedAt: string | null
  /** `true` en el alta (`article == null`): todavía no hay `updated_at`. */
  isNew: boolean
}

/**
 * «Último cambio» y no «Última edición»: `updated_at` también se mueve al
 * reordenar el listado y al publicar, no solo al editar contenido
 * (`guias-plan.md` §4.g). `fmtDateTime`, no relativo: la hora relativa sale
 * distinta en el render del servidor y en el del cliente.
 */
export function FileStatusSection({
  wordCount,
  minutes,
  updatedAt,
  publishedAt,
  isNew,
}: FileStatusSectionProps) {
  const rows: [string, string][] = [
    ['Palabras', wordCount.toLocaleString('es')],
    ['Lectura', wordCount === 0 ? '—' : `${minutes} min`],
    ['Último cambio', isNew ? 'Todavía no se guardó' : fmtDateTime(updatedAt)],
    ['Primera publicación', publishedAt ? fmtDate(publishedAt) : 'Nunca'],
  ]

  return (
    <section className="flex flex-col gap-1.5 border-t border-(--color-line) pt-4">
      <p className="label mb-0">Estado del archivo</p>
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between text-xs">
          <span className="text-(--color-ink-faint)">{label}</span>
          <span className="font-mono text-(--color-ink-soft)">{value}</span>
        </div>
      ))}
    </section>
  )
}
