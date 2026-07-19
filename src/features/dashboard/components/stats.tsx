import Link from 'next/link'
import { Car, Users, Bell, Gavel } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { getDashboardStatsData } from '@/features/dashboard/queries/stats'

/** Los 4 contadores del tope del dashboard — iguales para todas las perspectivas. */
export async function DashboardStats({ profileId }: { profileId: string }) {
  const { vehiclesCount, leadsCount, auctionsCount, unreadCount } =
    await getDashboardStatsData(profileId)

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatLink
        href="/vehiculos"
        icon={<Car size={16} />}
        label="Vehículos"
        value={vehiclesCount}
      />
      <StatLink
        href="/leads"
        icon={<Users size={16} />}
        label="Leads accesibles"
        value={leadsCount}
      />
      <StatLink
        href="/vehiculos?subasta=activa"
        icon={<Gavel size={16} />}
        label="Subastas activas"
        value={auctionsCount}
        accent
      />
      <StatLink
        href="/notificaciones"
        icon={<Bell size={16} />}
        label="Sin leer"
        value={unreadCount}
      />
    </div>
  )
}

function StatLink({
  href,
  icon,
  label,
  value,
  accent,
}: {
  href: string
  icon: React.ReactNode
  label: string
  value: number
  accent?: boolean
}) {
  return (
    <Link href={href} className="group">
      <Card className="p-4 transition-colors group-hover:border-(--color-line-strong)">
        <div className="flex items-center gap-2 text-(--color-ink-faint)">
          {icon}
          <span className="text-[0.68rem] font-bold uppercase tracking-widest">
            {label}
          </span>
        </div>
        <p
          className={`tabular mt-3 text-3xl font-semibold leading-none ${accent ? 'text-(--color-copper)' : ''}`}
        >
          {value}
        </p>
      </Card>
    </Link>
  )
}
