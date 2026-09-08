import Link from 'next/link'
import { ChevronRight, FileStack, Ship, UserRound } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { TAX_DUE_TONE_CLASS, type TaxDueLabel } from '../../lib/tax-payment'

/**
 * `Pertenece a`: dónde está agrupado este vehículo.
 *
 * Embarque y declaración son **agrupaciones logísticas** y llevan a su propia
 * pantalla. Cliente y cotizaciones son otra cosa —la superficie comercial— y
 * viven abajo, en la sección Relaciones, así que esa fila ancla ahí en vez de
 * navegar afuera: es la regla de "nada se apila" del drawer, trasladada a la
 * página.
 *
 * Los dos apuntan a su página: `/embarques/{id}` (G7) y `/declaraciones/{id}`
 * (G8). G11 migró el segundo, que hasta entonces seguía en `?open=`.
 *
 * La fila de la declaración lleva además el plazo de tributos como sub-línea:
 * es la alerta de mayor valor del módulo y era lo único que el drawer operativo
 * mostraba y esta página no. Sale de `taxDueLabel()`, la misma función que
 * redacta la columna de `/logistica/declaraciones`, así que **mira el pago** —
 * el `TaxDueBadge` viejo era solo por fecha y pintaba vencida una DUI ya
 * pagada.
 */
export function BelongsToCard({
  activeShipment,
  activeCustomsDeclaration,
  customsTaxDue,
  relationsAnchor,
}: {
  activeShipment: { id: string; reference: string | null } | null
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
  /** Plazo de tributos ya redactado (`taxDueLabel()`), o `null` si no hay
   *  declaración. Llega resuelto desde el servidor: es un hecho, no un cálculo
   *  de esta tarjeta. */
  customsTaxDue: TaxDueLabel | null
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
            activeShipment ? `/logistica/embarques/${activeShipment.id}` : null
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
              ? `/logistica/declaraciones/${activeCustomsDeclaration.id}`
              : null
          }
          {...(customsTaxDue ? { note: customsTaxDue } : {})}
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
  note,
}: {
  icon: React.ReactNode
  kicker: string
  value: string
  /** `null` = no hay a dónde ir; la fila se muestra apagada, no se oculta. */
  href: string | null
  /** Sub-línea opcional bajo el valor. Hoy solo el plazo de tributos. */
  note?: TaxDueLabel | undefined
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
        {note && (
          <span
            className={`block truncate text-[11.5px] ${TAX_DUE_TONE_CLASS[note.tone]}`}
          >
            {note.text}
          </span>
        )}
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
