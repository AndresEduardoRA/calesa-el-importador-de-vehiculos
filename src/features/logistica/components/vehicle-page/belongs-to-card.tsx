import Link from 'next/link'
import { ChevronRight, FileStack, Ship, UserRound } from 'lucide-react'
import { Card } from '@/components/ui/ui'

/**
 * `Pertenece a`: dónde está agrupado este vehículo.
 *
 * Embarque y declaración son **agrupaciones logísticas** y llevan a su propia
 * pantalla. Cliente y cotizaciones son otra cosa —la superficie comercial— y
 * viven abajo, en la sección Relaciones, así que esa fila ancla ahí en vez de
 * navegar afuera: es la regla de "nada se apila" del drawer, trasladada a la
 * página.
 *
 * Los dos enlaces apuntan todavía a `?open=`, que es lo que existe hoy; G7 y G8
 * los convierten en `/embarques/{id}` y `/declaraciones/{id}` con su redirect
 * 308, así que no se rompen en el medio.
 */
export function BelongsToCard({
  activeShipment,
  activeCustomsDeclaration,
  relationsAnchor,
}: {
  activeShipment: { id: string; reference: string | null } | null
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
  /** Ancla de la sección Relaciones, ej. `#relaciones`. */
  relationsAnchor: string
}) {
  return (
    <Card className="px-4 py-4">
      <h2 className="mb-3 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Pertenece a
      </h2>
      <div className="space-y-2">
        <Row
          icon={<Ship size={15} />}
          kicker="Embarque"
          value={
            activeShipment
              ? (activeShipment.reference ?? 'Sin referencia')
              : 'Sin asignar todavía'
          }
          href={
            activeShipment
              ? `/logistica/embarques?open=${activeShipment.id}`
              : null
          }
        />
        <Row
          icon={<FileStack size={15} />}
          kicker="Declaración de aduana"
          value={
            activeCustomsDeclaration
              ? (activeCustomsDeclaration.duiNumber ?? 'Sin número de DUI')
              : 'Sin asignar todavía'
          }
          href={
            activeCustomsDeclaration
              ? `/logistica/nacionalizacion?open=${activeCustomsDeclaration.id}`
              : null
          }
        />
        <Row
          icon={<UserRound size={15} />}
          kicker="Cliente y cotizaciones"
          value="Ver la ficha comercial"
          href={relationsAnchor}
        />
      </div>
    </Card>
  )
}

function Row({
  icon,
  kicker,
  value,
  href,
}: {
  icon: React.ReactNode
  kicker: string
  value: string
  /** `null` = no hay a dónde ir; la fila se muestra apagada, no se oculta. */
  href: string | null
}) {
  const inner = (
    <>
      <span
        className={
          href
            ? 'shrink-0 text-(--color-ink-soft)'
            : 'shrink-0 text-(--color-ink-faint)'
        }
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold tracking-[0.09em] text-(--color-ink-faint) uppercase">
          {kicker}
        </span>
        <span
          className={`block truncate text-[13px] font-medium ${
            href ? 'text-(--color-copper-ink)' : 'text-(--color-ink-faint)'
          }`}
        >
          {value}
        </span>
      </span>
      {href ? (
        <ChevronRight
          size={14}
          className="shrink-0 text-(--color-ink-faint)"
          aria-hidden
        />
      ) : null}
    </>
  )

  const className =
    'flex items-center gap-2.5 rounded-lg border border-(--color-line) bg-(--color-surface) px-3 py-2.5'

  return href ? (
    <Link
      href={href}
      className={`${className} hover:border-(--color-line-strong)`}
    >
      {inner}
    </Link>
  ) : (
    <div className={className}>{inner}</div>
  )
}
