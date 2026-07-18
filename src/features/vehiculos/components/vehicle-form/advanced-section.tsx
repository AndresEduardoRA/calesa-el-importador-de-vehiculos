/** Envuelve las secciones secundarias en un desplegable "Datos avanzados" en modo manual. */
export function AdvancedSection({
  collapse,
  children,
}: {
  collapse: boolean
  children: React.ReactNode
}) {
  if (!collapse) {
    return <>{children}</>
  }
  return (
    <details className="rounded-lg border border-(--color-line) bg-(--color-surface-2) [&[open]>summary]:mb-2">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-(--color-ink-soft) select-none">
        Datos avanzados
      </summary>
      <div className="space-y-6 px-2 pb-2">{children}</div>
    </details>
  )
}
