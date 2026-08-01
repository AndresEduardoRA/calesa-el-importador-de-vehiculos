import Link from 'next/link'

const TABS = [
  { key: 'tablero', href: '/logistica', label: 'Tablero' },
  { key: 'embarques', href: '/logistica/embarques', label: 'Embarques' },
] as const

/**
 * Sub-navegación entre las dos vistas de `logistica` (tablero por fase y
 * embarques). No se agregó un segundo ítem al sidebar para no duplicar
 * "Logística" dos veces ahí — son dos superficies de la misma feature, no
 * dos features distintas.
 */
export function LogisticaSubNav({
  active,
}: {
  active: 'tablero' | 'embarques'
}) {
  return (
    <div className="flex gap-1 border-b border-(--color-line)">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`px-3 py-2 text-sm font-medium ${
            active === t.key
              ? 'border-b-2 border-(--color-copper) text-(--color-copper)'
              : 'text-(--color-ink-faint) hover:text-(--color-ink)'
          }`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  )
}
