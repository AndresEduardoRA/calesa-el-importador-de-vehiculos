import Link from 'next/link'
import { ChevronRight, FileStack, Ship } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { belongsToLinks, type BelongsToLink } from '../../lib/belongs-to'
import { TAX_DUE_TONE_CLASS, type TaxDueLabel } from '../../lib/tax-payment'

/**
 * `Pertenece a`: dónde está agrupado este vehículo.
 *
 * Embarque y declaración son **agrupaciones logísticas** y llevan a su propia
 * pantalla: el embarque a la página de su grupo (`/logistica/embarques/grupo`,
 * por referencia — un embarque no es una fila propia, es el conjunto de
 * vehículos con la misma referencia en su transporte) y la declaración a
 * `/logistica/declaraciones/{id}`. La relación comercial (cliente y
 * cotizaciones) vive en el cajón *Relaciones*, no acá.
 *
 * La fila de la declaración lleva además el plazo de tributos como sub-línea:
 * es la alerta de mayor valor del módulo. Sale de `taxDueLabel()`, la misma
 * función que redacta la columna de `/logistica/declaraciones`, así que **mira
 * el pago**: no pinta vencida una DUI ya pagada.
 *
 * Una fila sin destino se muestra apagada y diciendo qué falta, no se oculta:
 * «Sin referencia de embarque» y «Sin declaración asignada» son hechos del
 * vehículo, y esconderlos haría parecer que la tarjeta no aplica.
 */
export function BelongsToCard({
  shipmentReference,
  activeCustomsDeclaration,
  customsTaxDue,
}: {
  /** La referencia de embarque de su transporte, o `null` si no tiene. */
  shipmentReference: string | null
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
  /** Plazo de tributos ya redactado (`taxDueLabel()`), o `null` si no hay
   *  declaración. Llega resuelto desde el servidor: es un hecho, no un cálculo
   *  de esta tarjeta. */
  customsTaxDue: TaxDueLabel | null
}) {
  const links = belongsToLinks({
    shipmentReference,
    declarationId: activeCustomsDeclaration?.id,
    declarationNumber: activeCustomsDeclaration?.duiNumber,
  })

  return (
    <Card className="px-4 py-4">
      <h2 className="mb-3 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Pertenece a
      </h2>
      <div className="space-y-2">
        <Row
          icon={<Ship size={15} />}
          kicker="Embarque"
          link={links.shipment}
          emptyValue="Sin referencia de embarque"
        />
        <Row
          icon={<FileStack size={15} />}
          kicker="Declaración de aduana"
          link={links.declaration}
          emptyValue="Sin declaración asignada"
          {...(customsTaxDue ? { note: customsTaxDue } : {})}
        />
      </div>
    </Card>
  )
}

function Row({
  icon,
  kicker,
  link,
  emptyValue,
  note,
}: {
  icon: React.ReactNode
  kicker: string
  /** `null` = no hay a dónde ir; la fila se muestra apagada, no se oculta. */
  link: BelongsToLink | null
  emptyValue: string
  /** Sub-línea opcional bajo el valor. Hoy solo el plazo de tributos. */
  note?: TaxDueLabel | undefined
}) {
  const inner = (
    <>
      <span
        className={
          link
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
            link ? 'text-(--color-copper-ink)' : 'text-(--color-ink-faint)'
          }`}
        >
          {link ? link.label : emptyValue}
        </span>
        {note && (
          <span
            className={`block truncate text-[11.5px] ${TAX_DUE_TONE_CLASS[note.tone]}`}
          >
            {note.text}
          </span>
        )}
      </span>
      {link ? (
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

  return link ? (
    <Link
      href={link.href}
      className={`${className} hover:border-(--color-line-strong)`}
    >
      {inner}
    </Link>
  ) : (
    <div className={className}>{inner}</div>
  )
}
