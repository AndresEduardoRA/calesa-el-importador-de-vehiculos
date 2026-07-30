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
    <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4 lg:gap-6">
      <StatLink
        href="/vehiculos"
        icon={<Car className="h-5 w-5 sm:h-6 sm:w-6 lg:h-8 lg:w-8" />}
        label="Vehículos"
        value={vehiclesCount}
        tone="brand"
      />

      <StatLink
        href="/leads"
        icon={<Users className="h-5 w-5 sm:h-6 sm:w-6 lg:h-8 lg:w-8" />}
        label="Leads"
        value={leadsCount}
        tone="pine"
      />

      <StatLink
        href="/vehiculos?subasta=activa"
        icon={<Gavel className="h-5 w-5 sm:h-6 sm:w-6 lg:h-8 lg:w-8" />}
        label="Subastas"
        value={auctionsCount}
        tone="copper"
      />

      <StatLink
        href="/notificaciones"
        icon={<Bell className="h-5 w-5 sm:h-6 sm:w-6 lg:h-8 lg:w-8" />}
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
          flex flex-col items-center justify-center
          text-center
          p-3
          min-h-24
          transition-all duration-200
          hover:-translate-y-0.5
          hover:shadow-theme-md

          sm:flex-row
          sm:justify-start
          sm:text-left
          sm:p-4
          sm:min-h-28

          lg:p-6
          lg:h-[120px]
        "
      >
        <div
          className={cn(
            'mb-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full sm:mb-0 sm:h-12 sm:w-12 lg:h-16 lg:w-16',
            chip,
          )}
        >
          {icon}
        </div>

        <div className="min-w-0 sm:ml-4">
          <p
            className={cn(
              'text-xl font-black leading-none tabular-nums sm:text-3xl',
              valueClass,
            )}
          >
            {value}
          </p>

          <p className="mt-1 break-words text-[11px] leading-tight font-medium text-(--color-ink-muted) sm:mt-2 sm:text-sm">
            {label}
          </p>
        </div>
      </Card>
    </Link>
  )
}
