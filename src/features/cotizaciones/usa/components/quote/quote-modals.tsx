import { ScrapedVehicleModal } from './scraped-vehicle-modal'
import { TransportModal } from './transport-modal'
import { FobModal } from './fob-modal'
import { TaxModal } from '../../../components/tax-modal'
import { DepreciationModal } from '../../../components/depreciation-modal'
import { manualVehicleSeed } from '../../utils/copart-input'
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
  // Ver `manualVehicleSeed`: en IAAI el campo Lote queda vacío (la URL trae el
  // itemID, no el lote) y la URL se guarda con su esquema.
  const { lot, sourceUrl } = manualVehicleSeed(raw)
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
            stored={imported.stored}
            phaseLock={imported.phaseLock}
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
