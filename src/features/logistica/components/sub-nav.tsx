import Link from 'next/link'

const TABS = [
  { key: 'tablero', href: '/logistica', label: 'Tablero' },
  { key: 'cadena', href: '/logistica/cadena', label: 'La cadena' },
  { key: 'embarques', href: '/logistica/embarques', label: 'Embarques' },
  {
    key: 'nacionalizacion',
    href: '/logistica/nacionalizacion',
    label: 'Nacionalización',
  },
  { key: 'archivos', href: '/logistica/archivos', label: 'Archivos' },
  { key: 'panel', href: '/logistica/panel', label: 'Panel' },
] as const

/**
 * ⚠ **Ya no se renderiza en ninguna parte (desde G0).** La navegación de la
 * sección es `LogisticsSidebar` —tres grupos, siete destinos—, montada en
 * `(logistica)/layout.tsx` en vez de por cada página. El archivo sigue acá, y
 * no es un olvido: `docs/logistica-redesign-v2.md` §D/G11 lo borra junto con el
 * tablero, `LogisticsViewSwitch` y el drawer operativo, después de que G6 y G7
 * demuestren sus reemplazos. Sus `TABS` apuntan además a dos rutas que se
 * mudaron (`/logistica/nacionalizacion` → `declaraciones`, `/logistica/panel` →
 * `medicion`), y no se actualizaron a propósito: nadie las lee.
 *
 * Lo que sigue describe cómo funcionaba.
 *
 * Sub-navegación entre las cinco vistas de `logistica` (tablero por fase,
 * embarques, nacionalización, archivos, panel). No se agregó un ítem por vista
 * al sidebar para no duplicar "Logística" cinco veces ahí — son superficies de
 * la misma feature, no features distintas. Nacionalización reusa el patrón
 * card+drawer de embarques (no es un tablero kanban nuevo, ver README,
 * sección "Nacionalización"): gestiona `customs_declarations`, una entidad
 * propia con sus propios campos (DUI, aforo, plazos, despachante), no un
 * filtro sobre `vehicle_states` como el tablero de operaciones. Archivos y
 * panel van al final a propósito: son las dos superficies de sola lectura
 * sobre lo que las otras tres operan —los documentos que dejan y las métricas
 * que producen—, así que se leen después de ellas y no antes.
 */
export function LogisticaSubNav({
  active,
}: {
  active:
    | 'tablero'
    | 'cadena'
    | 'embarques'
    | 'nacionalizacion'
    | 'archivos'
    | 'panel'
}) {
  return (
    // `overflow-x-auto`: con cinco pestañas la fila no entra en un móvil
    // angosto, y scrollear es preferible a que se apretujen o se corten.
    <div className="flex gap-1 overflow-x-auto border-b border-(--color-line)">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`shrink-0 px-3 py-2 text-sm font-medium whitespace-nowrap ${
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
