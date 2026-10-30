import {
  Anchor,
  Building2,
  Calculator,
  GitBranch,
  Globe,
  PhoneCall,
  ShieldCheck,
  UserCog,
} from 'lucide-react'
import { getConfigHubData } from '@/features/configuracion/queries/config-hub'
import { getConfigHubMetadata } from '@/features/configuracion/queries/config-hub-metadata'
import { canSeeQuoteFormulas } from '@/features/configuracion/queries/quote-formula-visibility'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { RegistrationToggle } from '@/features/configuracion/components/subs/settings/registration-toggle'
import { VisitedTtlForm } from '@/features/configuracion/components/subs/settings/visited-ttl-form'
import { CompanyInfoCard } from './company-info-card'
import { ClearVisitedCard } from './clear-visited-card'
import { SectionCard, type SectionCardTone } from './section-card'
import { IMPORT_SOURCE_LABEL } from '@/lib/import-source'
import type { ImportSource, UserRole } from '@/types/database'

const SOURCE_ORDER = {
  usa: 0,
  china: 1,
  office: 2,
  dealer: 3,
} as const satisfies Record<ImportSource, number>

export async function ConfigHub({ role }: { role: UserRole }) {
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const [{ settings }, can, canSeeFormulas] = await Promise.all([
    getConfigHubData(),
    getEffectivePermissions(),
    canSeeQuoteFormulas(),
  ])
  const canReadRoles = can.has('rbac.role.read')

  const metadata = await getConfigHubMetadata({
    isOwner,
    canReadRoles,
    canSeeFormulas,
  })

  const cotizacionMeta = [...metadata.formulaVersions]
    .sort((a, b) => SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source])
    .map((f) => `${IMPORT_SOURCE_LABEL[f.source] ?? f.source} v${f.version}`)

  type CardDef = {
    title: string
    sub: string
    meta: string[]
    route: string
    icon: typeof Calculator
    tone: SectionCardTone
  }

  const cards: CardDef[] = [
    {
      title: 'Cotización',
      sub: 'Fórmulas versionadas por origen. El ⚙ del cotizador publica una versión nueva al toque; el tipo de cambio y la presentación siguen aparte.',
      meta: cotizacionMeta,
      route: '/configuracion/cotizacion',
      icon: Calculator,
      tone: 'copper',
    },
    ...(isOwner
      ? [
          {
            title: 'Flujos de estado',
            sub: 'El camino que puede recorrer un vehículo y los saltos permitidos entre estados.',
            meta: [
              ...(metadata.states != null
                ? [`${metadata.states} estados`]
                : []),
              ...(metadata.transitions != null
                ? [`${metadata.transitions} transiciones`]
                : []),
            ],
            route: '/configuracion/flujos',
            icon: GitBranch,
            tone: 'pine' as const,
          },
        ]
      : []),
    ...(canReadRoles
      ? [
          {
            title: 'Roles y permisos',
            sub: 'Quién puede hacer qué. La matriz de permisos y los roles adicionales del equipo.',
            meta: [
              ...(metadata.roles != null ? [`${metadata.roles} roles`] : []),
              ...(metadata.permissions != null
                ? [`${metadata.permissions} permisos`]
                : []),
            ],
            route: '/configuracion/roles',
            icon: ShieldCheck,
            tone: 'rust' as const,
          },
        ]
      : []),
    {
      title: 'Equipo',
      sub: 'Personas con acceso, su rol, su cartera de leads y las bajas.',
      meta: [
        `${metadata.team} personas`,
        metadata.teamBlocked === 1
          ? '1 bloqueado'
          : `${metadata.teamBlocked} bloqueados`,
      ],
      route: '/configuracion/equipo',
      icon: UserCog,
      tone: 'neutral',
    },
    {
      title: 'Cola web',
      sub: 'Reparto de contactos del sitio público: quién está en la rueda y quién deja ir clientes.',
      meta: [
        metadata.unassignedLast30Days === 0
          ? 'Sin pendientes'
          : `${metadata.unassignedLast30Days} sin asignar (30d)`,
      ],
      route: '/configuracion/cola-web',
      icon: PhoneCall,
      tone: metadata.unassignedLast30Days > 0 ? 'copper' : 'neutral',
    },
    {
      title: 'Sitio web',
      sub: 'Contacto, redes y datos legales que ve elimportadordevehiculos.com.',
      meta:
        metadata.webSettings == null
          ? ['Fila no encontrada']
          : [
              ...(metadata.webSettings.whatsappMissing
                ? ['Sin WhatsApp de respaldo']
                : []),
              metadata.webSettings.missing === 0
                ? 'Completo'
                : `${metadata.webSettings.missing} campo${metadata.webSettings.missing === 1 ? '' : 's'} sin cargar`,
            ],
      route: '/configuracion/sitio-web',
      icon: Globe,
      tone:
        metadata.webSettings == null || metadata.webSettings.whatsappMissing
          ? 'rust'
          : metadata.webSettings.missing > 0
            ? 'copper'
            : 'neutral',
    },
    {
      title: 'Contactos',
      sub: 'Empresas y personas de logística: navieras, despachantes, talleres, grúas, warehouses y subastas.',
      meta: [`${metadata.contactCompanies} empresas`],
      route: '/configuracion/contactos',
      icon: Building2,
      tone: 'neutral',
    },
    {
      title: 'Puertos',
      sub: 'Puertos de origen y destino para operaciones logísticas: ubicación, zona y disponibilidad.',
      meta: [`${metadata.ports} puertos`],
      route: '/configuracion/puertos',
      icon: Anchor,
      tone: 'pine',
    },
  ]

  return (
    <div className="space-y-8">
      {isOwner && settings ? (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <CompanyInfoCard settings={settings} />
          <div className="flex flex-col gap-3">
            <RegistrationToggle open={settings.registration_open} />
            {isAdminOrOwner && (
              <VisitedTtlForm hours={settings.visited_ttl_hours} />
            )}
            <ClearVisitedCard />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:max-w-md">
          {isAdminOrOwner && settings && (
            <VisitedTtlForm hours={settings.visited_ttl_hours} />
          )}
          <ClearVisitedCard />
        </div>
      )}

      {cards.length > 0 && (
        <div>
          <p className="m-0 mb-3 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Secciones
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c) => (
              <SectionCard key={c.route} {...c} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
