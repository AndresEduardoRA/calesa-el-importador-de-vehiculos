interface EditorStatusBarProps {
  wordCount: number
  minutes: number
  slug: string
}

/**
 * Barra de estado del lienzo: palabras · minutos de lectura · ruta pública.
 * Absorbe el hint «≈ N min de lectura» que vivía bajo el cuerpo
 * (`guias-plan.md` §3.a).
 */
export function EditorStatusBar({
  wordCount,
  minutes,
  slug,
}: EditorStatusBarProps) {
  const slugPath = slug.trim() === '' ? '/guias/…' : `/guias/${slug}`
  return (
    <p className="shrink-0 border-t border-(--color-line) bg-(--color-paper-soft) px-4 py-2 text-center font-mono text-xs text-(--color-ink-faint) sm:px-6">
      {wordCount.toLocaleString('es')} palabras · {minutes} min de lectura ·{' '}
      {slugPath}
    </p>
  )
}
