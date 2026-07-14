import { ScrapedVehicleModal } from "./scraped-vehicle-modal";
import { TransportModal } from "./transport-modal";
import { FobModal } from "./fob-modal";
import { TaxModal } from "../../../components/tax-modal";
import { extractLot } from "../../utils";
import type { WizardState } from "../../types";
import type { WizardUpdate } from "../../../components/wizard-view-types";
import type { useVehicleSearch } from "../../../hooks/use-quote-wizard";

interface ToggleModal {
  open: boolean;
  onClose: () => void;
}

interface QuoteModalsProps {
  state: WizardState;
  update: WizardUpdate;
  vehicle: ReturnType<typeof useVehicleSearch>;
  transport: ToggleModal & { isChile: boolean };
  fob: ToggleModal;
  tax: ToggleModal;
}

export function QuoteModals({
  state,
  update,
  vehicle,
  transport,
  fob,
  tax,
}: QuoteModalsProps) {
  const lot = extractLot(state.lotOrUrl);
  const sourceUrl = state.lotOrUrl.includes("://") ? state.lotOrUrl : undefined;

  return (
    <>
      {/* Vehículo scrapeado */}
      {vehicle.showScrapedModal && vehicle.scrapingData && (
        <ScrapedVehicleModal
          lot={lot}
          data={vehicle.scrapingData}
          sourceUrl={sourceUrl}
          onSave={vehicle.handleScrapedSave}
          onClose={vehicle.closeScrapedModal}
        />
      )}

      {/* Creación manual */}
      {vehicle.showManualModal && (
        <ScrapedVehicleModal
          lot={lot}
          sourceUrl={sourceUrl}
          editDefaults={{ lot, name: state.title.trim() || undefined, source_url: sourceUrl }}
          onSave={vehicle.handleManualSave}
          onClose={vehicle.closeManualModal}
        />
      )}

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
      {vehicle.showEditModal &&
        state.linkedVehicle &&
        vehicle.editDefaults && (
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
  );
}
