import Link from 'next/link'
import { Car, Users, Bell, Gavel } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { getDashboardStatsData } from '@/features/dashboard/queries/stats'

type StatTone = 'brand' | 'pine' | 'copper' | 'rust'

const TONE_CLASSES: Record<StatTone, { chip: string; value: string }> = {
  brand: {
    chip: 'bg-(--color-copper-soft) text-(--color-copper)',
    value: 'text-(--color-ink)',
  },
  pine: {
    chip: 'bg-(--color-pine-soft) text-(--color-pine)',
    value: 'text-(--color-ink)',
  },
  copper: {
    chip: 'bg-(--color-copper-soft) text-(--color-copper)',
    value: 'text-(--color-copper)',
  },
  rust: {
    chip: 'bg-(--color-rust-soft) text-(--color-rust)',
    value: 'text-(--color-ink)',
  },
}

/** Los 4 contadores del tope del dashboard — iguales para todas las perspectivas. */
export async function DashboardStats({ profileId }: { profileId: string }) {
  const { vehiclesCount, leadsCount, auctionsCount, unreadCount } =
    await getDashboardStatsData(profileId)

  return (
    <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
      <StatLink
        href="/vehiculos"
        icon={<Car size={24} />}
        label="Vehículos"
        value={vehiclesCount}
        tone="brand"
      />
      <StatLink
        href="/leads"
        icon={<Users size={24} />}
        label="Leads"
        value={leadsCount}
        tone="pine"
      />
      <StatLink
        href="/vehiculos?subasta=activa"
        icon={<Gavel size={24} />}
        label="Subastas"
        value={auctionsCount}
        tone="copper"
      />
      <StatLink
        href="/notificaciones"
        icon={<Bell size={24} />}
        label="Sin leer"
        value={unreadCount}
        tone="rust"
      />
    </div>
  )
}

function StatLink({
  href,
  icon,
  label,
  value,
  tone,
}: {
  href: string
  icon: React.ReactNode
  label: string
  value: number
  tone: StatTone
}) {
  const { chip, value: valueClass } = TONE_CLASSES[tone]

  return (
    <Link href={href} className="group block">
      <Card
        className="
          flex items-center
          p-4 sm:p-5 lg:p-6
          min-h-24 sm:min-h-28 lg:h-[120px]
          transition-all duration-200
          hover:-translate-y-0.5
          hover:shadow-theme-md
        "
      >
        <div className="flex items-center gap-3 sm:gap-4 lg:gap-5">
          <div
            className={cn(
              'flex h-12 w-12 sm:h-14 sm:w-14 lg:h-16 lg:w-16 items-center justify-center rounded-full shrink-0',
              chip,
            )}
          >
            {icon}
          </div>

          <div className="min-w-0">
            <p
              className={cn(
                'text-2xl sm:text-3xl font-black leading-none tabular-nums',
                valueClass,
              )}
            >
              {value}
            </p>

            <p className="mt-1 sm:mt-2 text-xs sm:text-sm font-medium text-(--color-ink-muted)">
              {label}
            </p>
          </div>
        </div>
      </Card>
    </Link>
  )
}
