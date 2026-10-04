import { AlertTriangle } from 'lucide-react'
import { StatTile } from './stat-tile'
import type { StalledData } from '../../queries/logistics-metrics'

/**
 * Cifra hero del panel: vehículos trabados (métrica #1).
 *
 * El pie dice de dónde sale el umbral. Hoy las 12 fases tienen
 * `stale_after_days` en NULL, así que el número es el valor por defecto de
 * `app_settings` y no una decisión por fase — presentarlo como "el umbral de la
 * fase" sería inventarle una intención al catálogo. Cuando alguna fase defina
 * el suyo, el texto cambia solo.
 */
export function StalledCard({ data }: { data: StalledData }) {
  const withStalled = data.byPhase
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count)

  const thresholds = [...new Set(data.byPhase.map((p) => p.thresholdDays))]
  const umbralTexto = !data.policy.enabled
    ? 'La alerta por demora está apagada en el flujo de USA: ningún vehículo cuenta como trabado.'
    : data.allUseDefault
      ? `Sin permanencia mayor a ${data.policy.defaultDays} días — el valor por defecto de configuración, no un umbral propio de cada fase.`
      : thresholds.length === 1
        ? `Sin permanencia mayor a ${thresholds[0]} días.`
        : 'Cada fase con su propio umbral; las que no lo definen usan el valor por defecto.'

  return (
    <StatTile
      label="Vehículos trabados"
      value={data.total}
      tone={data.total > 0 ? 'critical' : 'good'}
      icon={<AlertTriangle size={16} />}
      hint={umbralTexto}
      {...(withStalled.length > 0
        ? {
            breakdown: withStalled.map((p) => ({
              label: p.stateName,
              value: `${p.count} · ${p.thresholdDays} d`,
            })),
          }
        : {})}
    />
  )
}
