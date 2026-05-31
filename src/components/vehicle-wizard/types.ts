import type { CopartScrapedData } from "@/app/(app)/vehiculos/actions";

export type WizardStep = "url" | "loading" | "scrape-error" | "form";
export type LoadingPhase = "checking" | "scraping";

export interface ParsedUrl {
  lot: string;
  name: string;
  year: string;
  location: string;
}

export interface VehicleValues {
  lot: string;
  name: string;
  price: string;
  year: string;
  transmission: string;
  color: string;
  vin: string;
  location: string;
  image_url: string;
  image_url_2: string;
  image_url_3: string;
  image_url_4: string;
  image_url_5: string;
  auction_date: string;
  auction_end_at: string;
  auction_auto_state_id: string;
  auction_note: string;
  current_state_id: string;
}

export type ParseResult =
  | { ok: true; data: ParsedUrl; normalizedUrl: string }
  | { ok: false; error: string };

export type { CopartScrapedData };
