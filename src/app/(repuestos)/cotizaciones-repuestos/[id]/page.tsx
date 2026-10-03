import { notFound } from 'next/navigation'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { QuoteScreen } from '@/features/repuestos/components/cotizador/quote-screen'
import { getPartQuote } from '@/features/repuestos/queries/part-quotes'
import { getPartStates } from '@/features/repuestos/queries/part-states'
import {
  canReadPartQuotes,
  getPartsPermissions,
} from '@/features/repuestos/queries/parts-permissions'
import { getQuotePartTypeOptions } from '@/features/repuestos/queries/quote-config'
import { getQuoteProjectContext } from '@/features/repuestos/queries/quote-project'
import { getQuoteWarehouseOptions } from '@/features/repuestos/queries/quote-warehouse'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'

export const dynamic = 'force-dynamic'

function first(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null
}

/**
 * Una cotización de repuestos guardada. Un borrador se edita (con `parts.quote.write`);
 * una aceptada o descartada es de sólo lectura, y quien sólo tiene `parts.cost.read` la
 * ve sin poder tocar nada.
 *
 * **Quien no tiene ninguna de las dos claves no ve nada, ni siquiera los totales:** 404.
 * Las líneas llevan costos y la base no devuelve ni la cotización (RLS), así que no hay
 * «sólo los totales» que mostrar sin una función nueva que los exponga; y los precios
 * que sí le conciernen ya están en los repuestos del proyecto una vez aceptada.
 */
export default async function CotizacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!(await canReadPartQuotes())) {
    notFound()
  }

  const quote = await getPartQuote(id)
  if (!quote) {
    notFound()
  }

  const [project, permissions, can, states] = await Promise.all([
    getQuoteProjectContext(quote.projectId),
    getPartsPermissions(),
    getEffectivePermissions(),
    getPartStates(),
  ])
  if (!project) {
    notFound()
  }
  const [typeOptions, warehouses] = await Promise.all([
    getQuotePartTypeOptions(
      quote.lines.flatMap((l) => (l.partTypeId ? [l.partTypeId] : [])),
    ),
    getQuoteWarehouseOptions(quote.warehouseId),
  ])

  return (
    <QuoteScreen
      key={quote.id}
      project={project}
      quote={quote}
      typeOptions={typeOptions}
      warehouses={warehouses}
      returnTo={sanitizeReturnTo(first(sp[RETURN_TO_PARAM]))}
      canWrite={permissions.canQuote}
      canAccept={permissions.canQuote && can.has('parts.project.write')}
      canConfigure={can.has('parts.quote_config.write')}
      acceptStates={states.filter((s) => s.isInitial && s.isActive)}
    />
  )
}
