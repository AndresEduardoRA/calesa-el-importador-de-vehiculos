import { scrapeVehicle, type CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";
import { create } from "zustand";

export type ScrapingStatus = "idle" | "loading" | "done" | "error";

interface ScrapingState {
  status: ScrapingStatus;
  data: CopartScrapedData | null;
  partial: boolean;
  source: "copart" | "iaai" | null;
  startScraping: (url: string) => Promise<void>;
  reset: () => void;
}

export const useScrapingStore = create<ScrapingState>((set) => ({
  status: "idle",
  data: null,
  partial: false,
  source: null,
  startScraping: async (url: string) => {
    set({ status: "loading", data: null, partial: false, source: null });
    const result = await scrapeVehicle(url);
    if (result.error || !result.data) {
      set({ status: "error" });
    } else {
      set({
        status: "done",
        data: result.data,
        partial: result.partial ?? false,
        source: result.source ?? null,
      });
    }
  },
  reset: () => set({ status: "idle", data: null, partial: false, source: null }),
}));
