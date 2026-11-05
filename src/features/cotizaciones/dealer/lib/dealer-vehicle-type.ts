import {
  mapFactorAcrossTables,
  type DepreciationTables,
} from '@/features/cotizaciones/depreciation'
import type { DealerPairInputs } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import { vehicleTypeRules } from '@/features/cotizaciones/lib/vehicle-type'
import type { VehicleType } from '@/features/cotizaciones/usa/types'

/** Lo que la regla de la pill necesita de afuera: las tablas DP y los defaults de la fórmula. */
export interface DealerTypeChangeContext {
  depreciation: DepreciationTables
  /** Documentación de la fórmula. */
  documentationDefault: number
  /** Export híbrido de la fórmula, por contenedor. */
  hybridExportDefaults: { 20: number; 40: number }
}

/**
 * Lo que cambia en el estado del cotizador dealer al elegir otra pill de tipo de
 * vehículo. Es `selectVehicleType` del cotizador USA, en una función pura:
 *
 * - **Moto ↔ no-moto** traslada el factor DP por año entre `usa_moto` y `usa` (son
 *   dos tablas distintas para el mismo año). Sin match se conserva el valor
 *   actual: lo que el usuario escribió no se pisa.
 * - **Documentación**: el default de la fórmula si el tipo la cuenta (Auto
 *   Gasolina, Híbrido / Eléctrico); 0 si no.
 * - **Export híbrido**: el default de cada contenedor con Híbrido / Eléctrico;
 *   `null` (sin export) con cualquier otro tipo.
 *
 * No toca el valor tabla, GA/IVA/ICE ni la póliza: USA → Chile los deshabilita y
 * el motor los pone en 0 (`effectiveDealerInputs`), pero el estado los conserva
 * para cuando se elija otro tipo.
 *
 * Sólo corre al ELEGIR una pill: abrir una cotización guardada no la llama, así
 * que no cambia ningún monto.
 */
export function dealerVehicleTypeChange(
  current: Pick<DealerPairInputs, 'vehicle_type' | 'gasoline_dp_factor'>,
  next: VehicleType,
  ctx: DealerTypeChangeContext,
): Pick<
  DealerPairInputs,
  | 'vehicle_type'
  | 'gasoline_dp_factor'
  | 'documentation'
  | 'hybrid_export_20'
  | 'hybrid_export_40'
> {
  const rules = vehicleTypeRules(next)
  const wasMoto = vehicleTypeRules(current.vehicle_type).isMoto

  let dpFactor = current.gasoline_dp_factor
  if (rules.isMoto !== wasMoto) {
    const src = wasMoto ? ctx.depreciation.usa_moto : ctx.depreciation.usa
    const dst = rules.isMoto ? ctx.depreciation.usa_moto : ctx.depreciation.usa
    dpFactor = mapFactorAcrossTables(src, dst, dpFactor) ?? dpFactor
  }

  return {
    vehicle_type: next,
    gasoline_dp_factor: dpFactor,
    documentation: rules.hasDocumentation ? ctx.documentationDefault : 0,
    hybrid_export_20: rules.hasHybridExport
      ? ctx.hybridExportDefaults[20]
      : null,
    hybrid_export_40: rules.hasHybridExport
      ? ctx.hybridExportDefaults[40]
      : null,
  }
}
