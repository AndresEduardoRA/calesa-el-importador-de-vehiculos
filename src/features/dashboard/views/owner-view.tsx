import { Card } from '@/components/ui/ui'
import { RecentVehiclesCard } from '../components/recent-vehicles-card'
import { StateDistribution } from '../components/state-distribution'
import { getOwnerDashboardData } from '../queries/owner-dashboard'

/** Perspectiva DUEÑO: vehículos recientes + inventario por estado. */
export async function OwnerDashboard() {
  const { recentVehicles, states } = await getOwnerDashboardData()
  const stateMap = new Map(states.map((s) => [s.id, s]))

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Vehículos recientes (col-span-2) */}
      <div className="lg:col-span-2 space-y-6">
        <RecentVehiclesCard vehicles={recentVehicles} stateMap={stateMap} />
      </div>

      {/* Inventario por estado */}
      <div className="space-y-6">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Inventario por estado</h2>
          <StateDistribution states={states} />
        </Card>
      </div>
    </div>
  )
}
