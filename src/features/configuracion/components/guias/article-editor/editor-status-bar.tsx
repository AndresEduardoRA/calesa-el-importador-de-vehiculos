interface EditorStatusBarProps {
  wordCount: number
  minutes: number
  slug: string
}

/**
 * Barra de estado del lienzo: palabras · minutos de lectura · ruta pública.
 * Absorbe el hint «≈ N min de lectura» que vivía bajo el cuerpo
 * (`guias-plan.md` §3.a). Con 0 palabras, «—» en vez de un tiempo de
 * lectura que no significa nada (`computeReadingMinutes` devuelve 1 para
 * un texto vacío) — mismo criterio que `FileStatusSection` (§6 caso 4).
 */
export function EditorStatusBar({
  wordCount,
  minutes,
  slug,
}: EditorStatusBarProps) {
  const slugPath = slug.trim() === '' ? '/guias/…' : `/guias/${slug}`
  const reading = wordCount === 0 ? '—' : `${minutes} min de lectura`
  return (
    <p className="shrink-0 border-t border-(--color-line) bg-(--color-paper-soft) px-4 py-2 text-center font-mono text-xs text-(--color-ink-faint) sm:px-6">
      {wordCount.toLocaleString('es')} palabras · {reading} · {slugPath}
    </p>
  )
}
