import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { FileStack, Search } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { boliviaToday } from '@/lib/dates'
import {
  NewCustomsDeclarationButton,
  CustomsTable,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getPerspective } from '@/lib/layout/perspective'
import {
  CUSTOMS_PAGE_SIZE,
  getCustomsActionCounts,
  getCustomsDeclarationsListData,
  type CustomsActionCounts,
} from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import type { CustomsActionKind } from '@/features/logistica/lib/tax-payment'
import type { CustomsListGroup } from '@/features/logistica/types'

export const dynamic = 'force-dynamic'

/**
 * `Declaraciones` (§B.6). Desde G8 el listado es una **tabla** y el detalle es
 * una **página** (`declaraciones/[id]`), no un drawer.
 *
 * `?open=<id>` es ahora un **308 a la página de detalle**, no un drawer. G11
 * migró los cuatro productores que lo emitían y borró `CustomsOpenDrawer`; el
 * redirect queda como red para los enlaces ya emitidos —notificaciones
 * mandadas, pestañas abiertas, marcadores—. De paso arregla un bug del puente
 * que se lleva por delante: `CustomsOpenDrawer` resolvía el id contra
 * `page.items`, o sea contra la PRIMERA página, así que un `?open=` de una DUI
 * más allá de la fila 20 no abría nada y no decía nada.
 */
export default async function DeclaracionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    aforo?: string
    open?: string
    n?: string
    terminadas?: string
  }>
}) {
  const sp = await searchParams

  // Antes de renderizar nada y contra el param CRUDO, igual que
  // `embarques/page.tsx` y que `redirectedChainHref` en `logistica/page.tsx`.
  if (sp.open) {
    permanentRedirect(`/logistica/declaraciones/${sp.open}`)
  }

  const [permissions, { role }] = await Promise.all([
    getLogisticsPermissions(),
    getPerspective(),
  ])
  // `/configuracion/contactos` es por ROL (dueño y admin): sólo a ellos se les
  // ofrece el enlace. Un enlace que no abre es navegación rota (H11).
  const canManageContacts = role === 'admin' || role === 'owner'
  const limit = Math.max(CUSTOMS_PAGE_SIZE, Number(sp.n) || CUSTOMS_PAGE_SIZE)
  const includeFinished = sp.terminadas === '1'

  const [page, actionCounts, catalogs] = await Promise.all([
    getCustomsDeclarationsListData({
      q: sp.q,
      aforo: sp.aforo,
      includeFinished,
      limit,
    }),
    getCustomsActionCounts(),
    getLogisticsCatalogs(),
  ])

  const remaining = page.total - page.items.length
  const nextHref = buildMoreHref(sp, limit + CUSTOMS_PAGE_SIZE)
  // H8: tres apartados en el orden que ya trae la base (en fase, las demás, terminadas).
  const sections = LIST_SECTIONS.map((sec) => ({
    ...sec,
    items: page.items.filter((d) => d.group === sec.group),
  })).filter((sec) => sec.items.length > 0)

  return (
    <section className="section mx-auto w-full max-w-295 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-none font-bold">Declaraciones</h1>
          {/* «Vencidas» sale del mismo `case` de `logistics_customs_tax_status()`
              que pinta cada fila (vía `getOverdueDeclarationsCount()`), así que
              no puede contradecirla — es el mismo número que el badge de la
              sidebar. No dice "vencidas hoy" como el prototipo: el hecho real es
              "vencida y sin pagar", sin importar hace cuántos días, y sumarle
              "hoy" prometería una precisión que la fecha no tiene. */}
          <p className="mt-1.5 text-[13px] text-(--color-ink-faint)">
            {page.total} {page.total === 1 ? 'declaración' : 'declaraciones'}
            {page.overdue != null && page.overdue > 0 && (
              <>
                {' · '}
                <span className="font-medium text-(--color-rust-ink)">
                  {page.overdue} {page.overdue === 1 ? 'vencida' : 'vencidas'}
                </span>
              </>
            )}
          </p>
        </div>
        {permissions.canWriteCustoms && (
          <NewCustomsDeclarationButton brokers={catalogs.contactCompanies} />
        )}
      </div>

      <ActionTiles counts={actionCounts} />

      <FilterBar
        placeholder="Buscar por número de DUI…"
        extraFilters={[
          {
            param: 'aforo',
            label: 'Canal de aforo',
            options: [
              { value: 'green', label: 'Verde' },
              { value: 'yellow', label: 'Amarillo' },
              { value: 'red', label: 'Rojo' },
            ],
          },
        ]}
      />

      {page.items.length === 0 ? (
        <DeclaracionesEmptyState
          hasAnyDeclarationEver={
            actionCounts['cargar-numero'] +
              actionCounts['registrar-pago'] +
              actionCounts['cerrar-dui'] +
              actionCounts['ver-plazos'] >
            0
          }
          hasCarriers={catalogs.contactCompanies.length > 0}
          canWriteCustoms={permissions.canWriteCustoms}
          canManageContacts={canManageContacts}
        />
      ) : (
        <>
          {sections.map((sec) => (
            <div key={sec.group} className="space-y-2">
              {sections.length > 1 || sec.group !== 'en_fase' ? (
                <div>
                  <h2 className="text-[13px] font-semibold text-(--color-ink)">
                    {sec.title}
                  </h2>
                  <p className="text-[12px] text-(--color-ink-faint)">
                    {sec.hint}
                  </p>
                </div>
              ) : null}
              <CustomsTable
                declarations={sec.items}
                today={boliviaToday()}
                canWriteCustoms={permissions.canWriteCustoms}
                canWriteExpenses={permissions.canWriteExpenses}
              />
            </div>
          ))}
          {remaining > 0 && (
            <div className="flex justify-center">
              <Link href={nextHref} className="btn btn-secondary btn-sm">
                Ver {Math.min(remaining, CUSTOMS_PAGE_SIZE)} más
              </Link>
            </div>
          )}
        </>
      )}

      {page.finished > 0 && (
        <div className="flex justify-center">
          <Link
            href={buildFinishedHref(sp, !includeFinished)}
            className="text-[12.5px] font-medium text-(--color-copper-ink) hover:underline"
          >
            {includeFinished
              ? 'Ocultar las terminadas'
              : `Ver ${page.finished === 1 ? 'la terminada' : `las ${page.finished} terminadas`}`}
          </Link>
        </div>
      )}
    </section>
  )
}

const LIST_SECTIONS: {
  group: CustomsListGroup
  title: string
  hint: string
}[] = [
  {
    group: 'en_fase',
    title: 'En las fases de la declaración',
    hint: 'Con algún vehículo en curso en una fase donde se arma la declaración.',
  },
  {
    group: 'otra',
    title: 'Las demás',
    hint: 'Sin vehículos, o con sus vehículos en curso en fases donde no se arma la declaración (Configuración → Flujos).',
  },
  {
    group: 'terminada',
    title: 'Terminadas',
    hint: 'Todos sus vehículos están en una fase final.',
  },
]

/** Muestra u oculta las terminadas conservando los filtros (vuelve a la primera página). */
function buildFinishedHref(
  sp: { q?: string; aforo?: string },
  show: boolean,
): string {
  const params = new URLSearchParams()
  if (sp.q) {
    params.set('q', sp.q)
  }
  if (sp.aforo) {
    params.set('aforo', sp.aforo)
  }
  if (show) {
    params.set('terminadas', '1')
  }
  const query = params.toString()
  return `/logistica/declaraciones${query ? `?${query}` : ''}`
}

/**
 * Mismo criterio que `EmbarquesEmptyState` (`embarques/page.tsx`): sin
 * ninguna declaración cargada nunca la sugerencia es de setup (navieras y
 * despachantes, si faltan — comparten catálogo con `contact_companies`) o de
 * crear la primera; con declaraciones que existen pero el filtro no deja
 * ninguna, la sugerencia es de filtro.
 */
function DeclaracionesEmptyState({
  hasAnyDeclarationEver,
  hasCarriers,
  canWriteCustoms,
  canManageContacts,
}: {
  hasAnyDeclarationEver: boolean
  hasCarriers: boolean
  canWriteCustoms: boolean
  canManageContacts: boolean
}) {
  if (hasAnyDeclarationEver) {
    return (
      <EmptyState
        icon={<Search size={32} />}
        title="Ninguna declaración coincide con el filtro"
        description="Probá con otro número de DUI, o quitá el canal de aforo."
      />
    )
  }

  if (!canWriteCustoms) {
    return (
      <EmptyState
        icon={<FileStack size={32} />}
        title="Sin declaraciones todavía"
        description="Todavía no se registró ninguna declaración."
      />
    )
  }

  if (!hasCarriers) {
    return (
      <EmptyState
        icon={<FileStack size={32} />}
        title="Sin declaraciones todavía"
        description={
          canManageContacts
            ? 'Antes de crear la primera, cargá navieras y despachantes.'
            : 'Antes de crear la primera, un administrador tiene que cargar navieras y despachantes.'
        }
        {...(canManageContacts
          ? {
              action: (
                <Link
                  href="/configuracion/contactos"
                  className="text-sm font-medium text-(--color-copper-ink) hover:underline"
                >
                  Administrar navieras
                </Link>
              ),
            }
          : {})}
      />
    )
  }

  return (
    <EmptyState
      icon={<FileStack size={32} />}
      title="Sin declaraciones todavía"
      description="Creá la primera con «Nueva declaración», arriba."
    />
  )
}

/** El «Ver N más» conserva los filtros y solo sube `n`. Es un enlace de
 *  servidor y no un fetch de cliente: la pantalla tiene 6 filas, no hace falta
 *  el aparato de La cadena. */
function buildMoreHref(
  sp: { q?: string; aforo?: string; terminadas?: string },
  next: number,
): string {
  const params = new URLSearchParams()
  if (sp.q) {
    params.set('q', sp.q)
  }
  if (sp.aforo) {
    params.set('aforo', sp.aforo)
  }
  if (sp.terminadas === '1') {
    params.set('terminadas', '1')
  }
  params.set('n', String(next))
  return `/logistica/declaraciones?${params.toString()}`
}

const TILE_DEF: {
  kind: CustomsActionKind
  label: string
  toneClass: string
}[] = [
  {
    kind: 'cargar-numero',
    label: 'Sin número de DUI',
    toneClass: 'text-(--color-ink-faint)',
  },
  {
    kind: 'registrar-pago',
    label: 'Tributos vencidos o por pagar',
    toneClass: 'text-(--color-rust-ink)',
  },
  {
    kind: 'ver-plazos',
    label: 'En trámite, dentro del plazo',
    toneClass: 'text-(--color-copper-ink)',
  },
  {
    kind: 'cerrar-dui',
    label: 'Pagadas, listas para cerrar',
    toneClass: 'text-(--color-pine-ink)',
  },
]

/**
 * Cuatro tiles, no cinco — ver `getCustomsActionCounts()`. Informativas, no
 * filtros: a diferencia de las tiles de estado de `/logistica/embarques`
 * (donde `status` ya es una columna filtrable), el "paso" de acá es un
 * `customsRowAction().kind` calculado en TypeScript; convertirlo en un
 * `?paso=` de la URL exigiría traer TODAS las declaraciones a la app para
 * filtrar ahí (la tabla pagina en SQL) — más aparato del que esta pantalla
 * necesita para 4 números de resumen.
 */
function ActionTiles({ counts }: { counts: CustomsActionCounts }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {TILE_DEF.map((t) => (
        <div
          key={t.kind}
          className="rounded-xl border border-(--color-line) bg-(--color-surface) px-3.5 py-3"
        >
          <span
            className={`tabular block text-xl font-semibold ${t.toneClass}`}
          >
            {counts[t.kind]}
          </span>
          <span className="mt-1 block text-xs text-(--color-ink-faint)">
            {t.label}
          </span>
        </div>
      ))}
    </div>
  )
}
