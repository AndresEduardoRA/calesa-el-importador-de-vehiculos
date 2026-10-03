import { notFound } from 'next/navigation'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { PartQuoteConfigGate } from '@/features/repuestos/components/cotizador/part-quote-config-gate'
import { QuoteProjectStep } from '@/features/repuestos/components/cotizador/quote-project-step'
import { QuoteScreen } from '@/features/repuestos/components/cotizador/quote-screen'
import { getPartStates } from '@/features/repuestos/queries/part-states'
import { getPartsPermissions } from '@/features/repuestos/queries/parts-permissions'
import {
  getQuoteConfigForNew,
  getQuotePartTypeOptions,
} from '@/features/repuestos/queries/quote-config'
import { getQuoteProjectContext } from '@/features/repuestos/queries/quote-project'
import { getQuoteWarehouseOptions } from '@/features/repuestos/queries/quote-warehouse'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

function first(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null
}

/**
 * Una cotización de repuestos nueva (`?proyecto=<id>`, con `?returnTo=` de dónde se
 * vino). Sin la clave `parts.quote.write` la ruta es un 404 (el layout del grupo ya pidió
 * `parts.project.read`). Sin proyecto, el primer paso es elegirlo o crearlo.
 *
 * Sin configuración, la tarjeta «Falta configurar el cotizador de repuestos»; con una
 * moneda sin nada cargado, «Falta configurar en BOB» (lo dice la pantalla, por moneda).
 */
export default async function NuevaCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const permissions = await getPartsPermissions()
  if (!permissions.canQuote) {
    notFound()
  }

  const returnTo = sanitizeReturnTo(first(sp[RETURN_TO_PARAM]))
  const projectId = first(sp['proyecto'])

  if (!projectId) {
    return (
      <QuoteProjectStep
        returnTo={returnTo}
        canCreateProject={permissions.canWriteProject}
      />
    )
  }

  const [project, config, can] = await Promise.all([
    getQuoteProjectContext(projectId),
    getQuoteConfigForNew(),
    getEffectivePermissions(),
  ])
  if (!project) {
    notFound()
  }
  const canConfigure = can.has('parts.quote_config.write')

  if (project.closed) {
    return (
      <div className="mx-auto max-w-xl space-y-3 text-center">
        <p
          role="status"
          className="card m-0 p-6 text-sm text-(--color-ink-soft)"
        >
          El proyecto «{project.vehicle.label}» está cerrado: reabrilo antes de
          cotizar.
        </p>
        <Link
          href={returnTo ?? `/repuestos/proyectos/${project.id}`}
          className="text-sm text-(--color-ink-soft) hover:text-(--color-copper)"
        >
          Volver
        </Link>
      </div>
    )
  }

  const [typeOptions, states, warehouses] = await Promise.all([
    getQuotePartTypeOptions(),
    getPartStates(),
    getQuoteWarehouseOptions(null),
  ])

  return (
    <PartQuoteConfigGate
      configured={config.configured}
      canConfigure={canConfigure}
    >
      <QuoteScreen
        key={project.id}
        project={project}
        snapshots={config.snapshots}
        typeOptions={typeOptions}
        warehouses={warehouses}
        returnTo={returnTo}
        canWrite
        canAccept={false}
        canConfigure={canConfigure}
        acceptStates={states.filter((s) => s.isInitial && s.isActive)}
      />
    </PartQuoteConfigGate>
  )
}
