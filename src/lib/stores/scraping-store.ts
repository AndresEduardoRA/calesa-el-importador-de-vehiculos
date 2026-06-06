import { scrapeCopartVehicle, type CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";
import { create } from "zustand";

export type ScrapingStatus = "idle" | "loading" | "done" | "error";

interface ScrapingState {
  status: ScrapingStatus;
  data: CopartScrapedData | null;
  startScraping: (url: string) => Promise<void>;
  reset: () => void;
}

export const useScrapingStore = create<ScrapingState>((set) => ({
  status: "idle",
  data: null,
  startScraping: async (url: string) => {
    set({ status: "loading", data: null });
    const result = await scrapeCopartVehicle(url);
    console.log("Scraping result:", result);
    if (result.error || !result.data) {
      set({ status: "error" });
    } else {
      set({ status: "done", data: result.data });
    }
  },
  reset: () => set({ status: "idle", data: null }),
}));
