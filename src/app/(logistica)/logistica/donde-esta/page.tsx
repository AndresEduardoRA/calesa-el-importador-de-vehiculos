import Link from 'next/link'
import { Lock, Search } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import {
  WhereIsItResultCard,
  WhereIsItSearch,
} from '@/features/logistica/components/where-is-it'
import { getWhereIsIt } from '@/features/logistica/queries/where-is-it'

export const dynamic = 'force-dynamic'

/**
 * **¿Dónde está?** (§B.3) — buscar un vehículo por lote, VIN o nombre y
 * contestar dónde está.
 *
 * Es el único destino de la nav nueva que ninguna fase posterior construye:
 * §D se lo da a G0. Entra la mitad que contesta la pregunta —búsqueda y
 * tarjeta de resultado—; el párrafo armado para el cliente, su botón `Copiar`
 * y el recorrido de 12 pasos quedan fuera (ver `WhereIsItResultCard`).
 *
 * Sin término de búsqueda no consulta nada: la pantalla arranca vacía a
 * propósito, con la barra enfocada.
 */
export default async function DondeEstaPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  const data = await getWhereIsIt(q)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="¿Dónde está?"
        subtitle="Buscá por lote, VIN o nombre y llevate la respuesta lista para contarle al cliente."
      />

      <div className="mx-auto w-full max-w-2xl space-y-5">
        <WhereIsItSearch />

        {!q?.trim() ? null : !data.hasAnyAccessibleVehicle ? (
          // Los dos vacíos que el resto del módulo ya distingue: sin acceso a
          // ningún vehículo es un candado, no encontrar nada es neutro.
          <EmptyState
            icon={<Lock size={32} />}
            title="Sin acceso a la logística"
            description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
          />
        ) : data.matches.length === 0 ? (
          <EmptyState
            icon={<Search size={32} />}
            title="Ningún vehículo coincide"
            description={`No hay nada en la cadena que responda a «${q}». Probá con el lote completo, el VIN o parte del nombre.`}
          />
        ) : data.answer ? (
          <WhereIsItResultCard answer={data.answer} />
        ) : (
          // Varios resultados: no se inventa cuál es «el» vehículo. Se listan
          // para elegir, diciendo cuántos hay en total por si la búsqueda fue
          // demasiado amplia.
          <div className="space-y-2">
            <p className="text-sm text-(--color-ink-faint)">
              {data.total} vehículos coinciden. Elegí uno:
            </p>
            <ul className="divide-y divide-(--color-line) overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg)">
              {data.matches.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/logistica/donde-esta?q=${encodeURIComponent(v.lot)}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-(--color-surface-2)"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {v.name}
                    </span>
                    <span className="tabular shrink-0 text-xs text-(--color-ink-faint)">
                      {v.lot}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
