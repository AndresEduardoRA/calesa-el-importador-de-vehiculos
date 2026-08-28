'use client'

/**
 * Aviso de perspectiva simulada (docs/buscador-global.md §5.4). **Incondicional**
 * mientras `simulating` sea `true` — nunca condicionado a si el ámbito
 * efectivamente recortó algo: condicionarlo sería, en sí mismo, un contador de
 * existencia ("hay algo que no estás viendo").
 */
export function GlobalSearchSimulatingBanner({
  simulating,
  label,
}: {
  simulating: boolean
  label: string
}) {
  if (!simulating) {
    return null
  }

  return (
    <p className="border-b border-(--color-line) bg-(--color-surface-2) px-4 py-2 text-xs text-(--color-ink-soft)">
      Simulando {label} — se ocultan resultados fuera de su alcance.
    </p>
  )
}
