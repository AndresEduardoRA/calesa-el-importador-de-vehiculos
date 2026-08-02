import Link from 'next/link'

const TABS = [
  { key: 'tablero', href: '/logistica', label: 'Tablero' },
  { key: 'embarques', href: '/logistica/embarques', label: 'Embarques' },
  {
    key: 'nacionalizacion',
    href: '/logistica/nacionalizacion',
    label: 'Nacionalización',
  },
] as const

/**
 * Sub-navegación entre las tres vistas de `logistica` (tablero por fase,
 * embarques, nacionalización). No se agregó un ítem por vista al sidebar
 * para no duplicar "Logística" tres veces ahí — son superficies de la misma
 * feature, no features distintas. Nacionalización reusa el patrón
 * card+drawer de embarques (no es un tablero kanban nuevo, ver README,
 * sección "Nacionalización"): gestiona `customs_declarations`, una entidad
 * propia con sus propios campos (DUI, aforo, plazos, despachante), no un
 * filtro sobre `vehicle_states` como el tablero de operaciones.
 */
export function LogisticaSubNav({
  active,
}: {
  active: 'tablero' | 'embarques' | 'nacionalizacion'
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
