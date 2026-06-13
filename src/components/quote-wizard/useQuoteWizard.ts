"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createVehicleFromScrapedData,
  fetchVehicleById,
  lookupVehicleByLot,
  saveQuote,
  searchVehicles,
} from "@/app/(app)/cotizaciones/nuevo/actions";
import type { VehicleFormDefaults } from "@/components/vehicle-form-cards";
import type { Vehicle } from "@/types/database";
import { useScrapingStore } from "@/lib/stores/scraping-store";
import { extractLot, toQuoteInputs } from "./utils";
import { isAuctionUrl } from "./VehicleSection";
import type { LinkedVehicle, WizardState } from "./types";
import type { WizardDefaults, WizardUpdate } from "./wizard-view-types";

type SearchResult = Pick<Vehicle, "id" | "lot" | "name" | "image_url">;

/* ──────────────────── Búsqueda / scraping de vehículo ─────────────────── */

export function useVehicleSearch({
  state,
  update,
}: {
  state: WizardState;
  update: WizardUpdate;
}) {
  const scraping = useScrapingStore();

  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [pendingAuctionUrl, setPendingAuctionUrl] = useState<string | null>(
    null,
  );

  const [showScrapedModal, setShowScrapedModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editDefaults, setEditDefaults] = useState<VehicleFormDefaults | null>(
    null,
  );

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSavingRef = useRef(false);

  const scrapingDone =
    scraping.status === "done" &&
    scraping.data != null &&
    !state.linkedVehicle;

  // Auto-guardar el vehículo cuando termina el scraping.
  useEffect(() => {
    if (!scrapingDone || autoSavingRef.current) return;
    autoSavingRef.current = true;

    const lot = extractLot(state.lotOrUrl);
    const sourceUrl = state.lotOrUrl.includes("://")
      ? state.lotOrUrl
      : undefined;
    const data = scraping.data!;

    createVehicleFromScrapedData(lot, data, sourceUrl).then((res) => {
      autoSavingRef.current = false;
      if (res.error || !res.id) {
        setShowScrapedModal(true);
        return;
      }
      const vehicle: LinkedVehicle = {
        id: res.id,
        lot,
        name: data.name ?? "",
        image_url: data.images?.[0] ?? null,
      };
      update({
        linkedVehicle: vehicle,
        title: vehicle.name,
        lotOrUrl: vehicle.lot,
      });
      scraping.reset();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrapingDone]);

  // Limpiar el timer de debounce al desmontar.
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const runSearch = useCallback(async (query: string) => {
    setIsSearching(true);
    const { vehicles } = await searchVehicles(query);
    setSearchResults(vehicles);
    setIsSearching(false);
  }, []);

  const handleTitleChange = useCallback(
    (value: string) => {
      update({ title: value });
      if (searchTimer.current) clearTimeout(searchTimer.current);

      if (isAuctionUrl(value)) {
        update({ lotOrUrl: value, title: value });
        setSearchResults([]);

        const lot = extractLot(value);
        if (/^\d{6,}$/.test(lot)) {
          setIsSearching(true);
          lookupVehicleByLot(lot).then(({ vehicle }) => {
            setIsSearching(false);
            if (vehicle) {
              update({
                linkedVehicle: vehicle,
                title: vehicle.name,
                lotOrUrl: vehicle.lot,
              });
              setPendingAuctionUrl(null);
            } else {
              setPendingAuctionUrl(value);
            }
          });
        } else {
          setIsSearching(false);
          setPendingAuctionUrl(value);
        }
        return;
      }

      setPendingAuctionUrl(null);

      if (value.trim().length >= 2) {
        setIsSearching(true);
        searchTimer.current = setTimeout(() => runSearch(value.trim()), 300);
      } else {
        setSearchResults([]);
        setIsSearching(false);
      }
    },
    [runSearch, update],
  );

  const handleSelectVehicle = useCallback(
    (vehicle: LinkedVehicle) => {
      update({
        title: vehicle.name,
        linkedVehicle: vehicle,
        lotOrUrl: vehicle.lot,
      });
      setSearchResults([]);
      setPendingAuctionUrl(null);
    },
    [update],
  );

  const handleStartScraping = useCallback(() => {
    if (!pendingAuctionUrl) return;
    setPendingAuctionUrl(null);
    scraping.startScraping(pendingAuctionUrl);
  }, [pendingAuctionUrl, scraping]);

  const handleOpenManual = useCallback(() => {
    setPendingAuctionUrl(null);
    setShowManualModal(true);
  }, []);

  const handleUnlinkVehicle = useCallback(() => {
    update({ linkedVehicle: null, lotOrUrl: "" });
  }, [update]);

  const handleSaveTitleOnly = useCallback(() => {
    update({ linkedVehicle: null });
  }, [update]);

  const handleEditVehicle = useCallback(async () => {
    if (!state.linkedVehicle) return;
    const res = await fetchVehicleById(state.linkedVehicle.id);
    if (res.error) return;
    setEditDefaults(res as VehicleFormDefaults);
    setShowEditModal(true);
  }, [state.linkedVehicle]);

  const handleScrapedSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({ linkedVehicle: vehicle });
      setShowScrapedModal(false);
      scraping.reset();
    },
    [scraping, update],
  );

  const handleManualSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({ linkedVehicle: vehicle });
      setShowManualModal(false);
    },
    [update],
  );

  const handleEditSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({
        linkedVehicle: vehicle,
        title:
          state.title === state.linkedVehicle?.name
            ? vehicle.name
            : state.title,
      });
      setShowEditModal(false);
      setEditDefaults(null);
    },
    [state.linkedVehicle?.name, state.title, update],
  );

  const openScrapedModal = useCallback(() => setShowScrapedModal(true), []);
  const closeScrapedModal = useCallback(() => setShowScrapedModal(false), []);
  const closeManualModal = useCallback(() => setShowManualModal(false), []);
  const closeEditModal = useCallback(() => {
    setShowEditModal(false);
    setEditDefaults(null);
  }, []);

  return {
    // Sección de vehículo / búsqueda
    searchResults,
    isSearching,
    pendingAuctionUrl,
    scrapingDone,
    scrapingStatus: scraping.status,
    handleTitleChange,
    handleSelectVehicle,
    handleStartScraping,
    handleOpenManual,
    handleUnlinkVehicle,
    handleSaveTitleOnly,
    handleEditVehicle,
    openScrapedModal,

    // Estado y handlers de modales
    scrapingData: scraping.data,
    showScrapedModal,
    showManualModal,
    showEditModal,
    editDefaults,
    handleScrapedSave,
    handleManualSave,
    handleEditSave,
    closeScrapedModal,
    closeManualModal,
    closeEditModal,
  };
}

/* ───────────────────────────── Guardado ──────────────────────────────── */

export function useQuoteSave(state: WizardState) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaveError(null);

    const referenceUrl =
      !state.linkedVehicle && state.lotOrUrl.includes("://")
        ? state.lotOrUrl
        : null;

    await saveQuote(toQuoteInputs(state), {
      vehicle_id: state.linkedVehicle?.id ?? null,
      lead_id: state.leadId || null,
      vehicle_type: state.vehicleType,
      reference_url: referenceUrl,
      kind: state.kind,
      invoice_number:
        state.kind === "final" && state.invoice_number
          ? state.invoice_number
          : null,
      invoice_url:
        state.kind === "final" && state.invoice_url ? state.invoice_url : null,
      invoice_amount_usd:
        state.kind === "final" ? (state.invoice_amount_usd ?? null) : null,
      invoice_date:
        state.kind === "final" && state.invoice_date
          ? state.invoice_date
          : null,
      title: state.title || null,
    }).catch((e: unknown) => {
      if (e instanceof Error && e.message !== "NEXT_REDIRECT") {
        setSaveError(e.message);
      }
    });

    setSaving(false);
  }, [state]);

  return { saving, saveError, handleSave };
}

/* ────────────────────────── Configuración avanzada ───────────────────── */

export function useAdvancedConfig({
  state,
  defaults,
  update,
  showPolicy,
}: {
  state: WizardState;
  defaults: WizardDefaults;
  update: WizardUpdate;
  showPolicy: boolean;
}) {
  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility ||
    (showPolicy &&
      (state.policy_garage_invoice !== defaults.policy_garage_invoice ||
        state.policy_agencia !== defaults.policy_agencia ||
        state.policy_gas_and_sao !== defaults.policy_gas_and_sao ||
        state.policy_sales_invoice !== defaults.policy_sales_invoice ||
        state.policy_storage !== defaults.policy_storage));

  const resetAdvanced = useCallback(() => {
    update({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
      ga_percent: defaults.ga_percent,
      ice_percent: defaults.ice_percent,
      iva_percent: defaults.iva_percent,
      policy_garage_invoice: defaults.policy_garage_invoice,
      policy_agencia: defaults.policy_agencia,
      policy_gas_and_sao: defaults.policy_gas_and_sao,
      policy_sales_invoice: defaults.policy_sales_invoice,
      policy_storage: defaults.policy_storage,
    });
  }, [defaults, update]);

  return { advancedModified, resetAdvanced };
}
