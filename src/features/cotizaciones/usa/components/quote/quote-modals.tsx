import { ScrapedVehicleModal } from './scraped-vehicle-modal'
import { TransportModal } from './transport-modal'
import { FobModal } from './fob-modal'
import { TaxModal } from '../../../components/tax-modal'
import { DepreciationModal } from '../../../components/depreciation-modal'
import { extractLot } from '../../utils'
import type { WizardState, WizardUpdate } from '../../types'
import type { useVehicleSearch } from '../../../hooks/use-quote-wizard'
import type { DepreciationScope } from '@/features/configuracion/types'

interface ToggleModal {
  open: boolean
  onClose: () => void
}

interface QuoteModalsProps {
  state: WizardState
  update: WizardUpdate
  vehicle: ReturnType<typeof useVehicleSearch>
  transport: ToggleModal & { isChile: boolean }
  fob: ToggleModal
  tax: ToggleModal
  depreciation: ToggleModal & { initialScope: DepreciationScope }
}

export function QuoteModals({
  state,
  update,
  vehicle,
  transport,
  fob,
  tax,
  depreciation,
}: QuoteModalsProps) {
  // Alta manual: el texto tecleado/pegado en VehicleQuickFind es la fuente
  // (manualSeed); state.lotOrUrl queda como fallback para el único otro
  // escritor con URL potencial (prefill de "cotizar de nuevo").
  const raw = (vehicle.manualSeed || state.lotOrUrl).trim()
  // `extractLot` devuelve el input entero cuando no reconoce ningún patrón,
  // así que sin este filtro el alta manual tras un enlace no soportado (o una
  // URL de búsqueda) sembraba el campo obligatorio "Lote" con la URL completa.
  const extracted = extractLot(raw)
  const lot = /^\d{6,9}$/.test(extracted) ? extracted : ''
  const sourceUrl = raw.includes('://') ? raw : undefined
  const imported = vehicle.importPayload

  return (
    <>
      {/* Crear vehículo: confirmación de importado (Copart) o alta manual */}
      {vehicle.showManualModal &&
        (imported ? (
          <ScrapedVehicleModal
            lot={imported.lot}
            data={imported.data}
            sourceUrl={imported.sourceUrl}
            vehicleId={imported.vehicleId}
            platformHint={imported.platform}
            onSave={vehicle.handleManualSave}
            onClose={vehicle.closeManualModal}
          />
        ) : (
          <ScrapedVehicleModal
            lot={lot}
            sourceUrl={sourceUrl}
            editDefaults={{
              lot,
              name: state.title.trim() || undefined,
              source_url: sourceUrl,
            }}
            onSave={vehicle.handleManualSave}
            onClose={vehicle.closeManualModal}
          />
        ))}

      {/* Precios de transporte */}
      <TransportModal
        open={transport.open}
        onClose={transport.onClose}
        isChile={transport.isChile}
        onSelect={(price) => update({ transport: price })}
      />

      {/* Ayuda FOB / MSRP */}
      <FobModal open={fob.open} onClose={fob.onClose} />

      {/* Referencia de impuestos */}
      <TaxModal
        open={tax.open}
        onClose={tax.onClose}
        onSelectGa={(v) => update({ ga_percent: v })}
        onSelectIva={(v) => update({ iva_percent: v })}
        onSelectIce={(v) => update({ ice_percent: v })}
      />

      {/* Factores de depreciación */}
      <DepreciationModal
        open={depreciation.open}
        onClose={depreciation.onClose}
        initialScope={depreciation.initialScope}
      />

      {/* Editar vehículo vinculado */}
      {vehicle.showEditModal && state.linkedVehicle && vehicle.editDefaults && (
        <ScrapedVehicleModal
          lot={state.linkedVehicle.lot}
          vehicleId={state.linkedVehicle.id}
          editDefaults={vehicle.editDefaults}
          onSave={vehicle.handleEditSave}
          onClose={vehicle.closeEditModal}
          onIgnoreIncomplete={vehicle.handleIgnoreIncomplete}
          warnEmpty={!!state.linkedVehicle.vehicleIncomplete}
        />
      )}
    </>
  )
}
