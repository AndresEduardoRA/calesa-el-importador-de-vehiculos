/** Valores por defecto del formulario de vehículo (edición y wizard de cotización). */
export type VehicleFormDefaults = Partial<{
  lot: string | undefined
  name: string | undefined
  vin: string | undefined
  year: string | undefined
  transmission: string | undefined
  color: string | undefined
  mileage: string | undefined
  location: string | undefined
  engine_type: string | undefined
  cylinders: string | undefined
  drivetrain: string | undefined
  fuel_type: string | undefined
  has_key: string | undefined // "true" | "false" | ""
  title_code: string | undefined
  run_and_drive: string | undefined // "true" | "false" | ""
  image_url: string | undefined
  image_url_2: string | undefined
  image_url_3: string | undefined
  image_url_4: string | undefined
  image_url_5: string | undefined
  /** Todas las URLs scrapeadas de Copart (para el selector "elegir 5"). */
  all_images: string[] | undefined
  auction_date: string | undefined
  auction_end_at: string | undefined
  auction_note: string | undefined
  sale_status: string | undefined
  sale_flags: string[] | undefined
  buy_now_price: string | undefined
  estimated_retail_value: string | undefined
  primary_damage: string | undefined
  secondary_damage: string | undefined
  vehicle_type: string | undefined
  body_style: string | undefined
  /** Enlace de origen (URL de Copart). */
  source_url: string | undefined
  /** Zona horaria IANA del yard (origen de la hora escrapeada). */
  yard_time_zone: string | undefined
}>
