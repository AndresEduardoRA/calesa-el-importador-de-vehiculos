import type { CopartScrapedData } from "@/features/vehiculos/actions/actions-copart";

export type WizardStep = "url" | "loading" | "form";

export interface ParsedUrl {
  lot: string;
  name: string;
  year: string;
  location: string;
  /** URL de origen (enlace Copart normalizado). */
  source_url: string;
}

export interface VehicleValues {
  lot: string;
  name: string;
  year: string;
  transmission: string;
  color: string;
  mileage: string;
  location: string;
  engine_type: string;
  cylinders: string;
  drivetrain: string;
  fuel_type: string;
  has_key: string; // "true" | "false" | ""
  title_code: string;
  run_and_drive: string; // "true" | "false" | ""
  buy_now_price: string;
  estimated_retail_value: string;
  primary_damage: string;
  secondary_damage: string;
  vehicle_type: string;
  body_style: string;
  source_url: string;
  image_url: string;
  image_url_2: string;
  image_url_3: string;
  image_url_4: string;
  image_url_5: string;
  auction_date: string;
  auction_end_at: string;
  auction_auto_state_id: string;
  auction_note: string;
  sale_status: string;
  sale_flags: string[];
  yard_time_zone: string;
  current_state_id: string;
  /** Todas las URLs de imágenes scrapeadas de Copart (para el selector "elegir 5"). */
  all_images: string[];
}

export type ParseResult =
  | { ok: true; data: ParsedUrl; normalizedUrl: string }
  | { ok: false; error: string };

export type { CopartScrapedData };
