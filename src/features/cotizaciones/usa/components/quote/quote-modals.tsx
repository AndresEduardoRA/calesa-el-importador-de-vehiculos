import { ScrapedVehicleModal } from './scraped-vehicle-modal'
import { TransportModal } from './transport-modal'
import { FobModal } from './fob-modal'
import { TaxModal } from '../../../components/tax-modal'
import { extractLot } from '../../utils'
import type { WizardState, WizardUpdate } from '../../types'
import type { useVehicleSearch } from '../../../hooks/use-quote-wizard'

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
}

export function QuoteModals({
  state,
  update,
  vehicle,
  transport,
  fob,
  tax,
}: QuoteModalsProps) {
  // Alta manual: el texto tecleado/pegado en VehicleQuickFind es la fuente
  // (manualSeed); state.lotOrUrl queda como fallback para el único otro
  // escritor con URL potencial (prefill de "cotizar de nuevo").
  const raw = (vehicle.manualSeed || state.lotOrUrl).trim()
  const lot = extractLot(raw)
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
