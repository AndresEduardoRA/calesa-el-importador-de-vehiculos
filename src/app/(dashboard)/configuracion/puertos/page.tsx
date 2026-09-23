import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import {
  getPortsData,
  getPortsDefaultCountry,
} from '@/features/configuracion/queries/ports'
import { getPersonalDefaultCountry } from '@/features/configuracion/lib/ports-default'
import {
  defaultActiveCountry,
  groupPortsByCountry,
} from '@/features/configuracion/lib/ports-country'
import { PuertosLoader } from '@/features/configuracion/components/puertos-loader'

export const dynamic = 'force-dynamic'

export default async function PuertosPage({
  searchParams,
}: {
  searchParams: Promise<{ pais?: string }>
}) {
  const profile = await requireRole('admin', 'owner')
  const [ports, personalDefault, globalDefault, sp] = await Promise.all([
    getPortsData(),
    getPersonalDefaultCountry(),
    getPortsDefaultCountry(),
    searchParams,
  ])

  // Precedencia de §3.c del plan: ?pais= → cookie personal → app_settings →
  // primer país con puertos. Se resuelve acá, en el Server Component, para
  // que el primer render del cliente ya arranque en el país correcto — sin
  // esto habría un salto visible apenas la cookie se lee del lado del
  // cliente. Y siempre validado contra los países que HOY tienen puertos: un
  // país que se quedó sin ninguno no es una pestaña alcanzable (§2.d/§3.c).
  const groups = groupPortsByCountry(ports)
  const countriesWithPorts = new Set(groups.map((g) => g.country))
  const validOrNull = (country: string | null | undefined) =>
    country && countriesWithPorts.has(country) ? country : null
  const initialCountry =
    validOrNull(sp.pais) ??
    validOrNull(personalDefault) ??
    validOrNull(globalDefault) ??
    defaultActiveCountry(groups)

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        title="Puertos"
        subtitle="Puertos disponibles para operaciones logísticas: ubicación, zona y disponibilidad."
      />

      <PuertosLoader
        userId={profile.id}
        initialPorts={ports}
        initialCountry={initialCountry}
        globalDefaultCountry={globalDefault}
        personalDefaultCountry={personalDefault}
        canSetGlobalDefault={profile.role === 'owner'}
      />
    </div>
  )
}
