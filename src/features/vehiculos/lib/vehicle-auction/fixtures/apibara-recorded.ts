import type { ApibaraVehicle } from '../types'

// Respuestas REALES de apibara.tech (vía `GET /vehicles/urltodetails`, el mismo
// endpoint que usa `fetch.ts`), recortadas a los campos que `parse.ts` lee más
// algunos vecinos para que el shape anidado sea representativo. NO son una
// transcripción del OpenAPI spec (desactualizado, ver docs/ESTADO.md).
//
// Las leen `parse.test.ts` y el modo fixture del scrape (`../fixture.ts`, sólo
// para el e2e compilado): una sola copia de lo grabado.

/** Copart, lote 51015256 — 2014 Cadillac Escalade. Specs ricas. */
export const COPART_RICH: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '51015256',
  vin: '1GYS4KEF1ER114026',
  title: '2014 CADILLAC ESCALADE ESV PLATINUM',
  year: 2014,
  make: 'CADILLAC',
  model: 'ESCALADE',
  type: null,
  auction: { state: 'finished', auction_at: '2026-04-24T14:00:00+00:00' },
  pricing: { current_bid_usd: 650, buy_now_usd: null },
  location: { display: 'Windham (ME)' },
  condition: {
    run_condition: { value: 'RUNS AND DRIVES' },
    has_key: true,
    primary_damage: 'Normal wear',
    secondary_damage: null,
  },
  odometer: { mi: 269624, km: 433917 },
  vehicle_specs: {
    exterior_color: 'Black',
    engine: { raw: '6.2L 8' },
    transmission: 'Automatic',
    fuel_type: 'Flexible',
    drive_type: 'ALL WHEEL DRIVE',
    body_style: null,
  },
  sale_document: { name: 'CERTIFICATE OF TITLE' },
  media: {
    thumbs: [
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_ful.jpg',
    ],
    items: [
      {
        type: 'image',
        thumb:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_ful.jpg',
        full: 'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
        large:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/ba0f2571_hrs.jpg',
      },
      {
        type: 'image',
        thumb:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_ful.jpg',
        full: 'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
        large:
          'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/0426/e3451e93_hrs.jpg',
      },
    ],
  },
}

/**
 * Copart, lote 98436375 — 2025 Utility VS2RA (un trailer). `vehicle_specs`
 * casi todo `null`, `odometer` presente pero en `{mi:0, km:0}` (sin dato
 * real, no "cero millas"), `run_condition.value: "Unknown"` (un tercer
 * valor real, distinto de "RUNS AND DRIVES").
 */
export const COPART_SPARSE: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '98436375',
  vin: '3UTVS2533S8449039',
  title: '2025 UTILITY VS2RA',
  year: 2025,
  make: 'UTILITY',
  model: 'VS2RA',
  type: 'TRAILERS',
  auction: { state: 'open', auction_at: '2026-09-01T14:00:00+00:00' },
  pricing: { current_bid_usd: 0, buy_now_usd: 20500 },
  location: { display: 'Columbus (OH)' },
  condition: {
    run_condition: { value: 'Unknown' },
    has_key: false,
    primary_damage: 'All over',
    secondary_damage: null,
  },
  odometer: { mi: 0, km: 0 },
  vehicle_specs: {
    exterior_color: 'White',
    engine: { raw: null },
    transmission: null,
    fuel_type: null,
    drive_type: null,
    body_style: null,
  },
  sale_document: { name: 'SALVAGE CERTIFICATE' },
  media: {
    thumbs: [
      'https://cs.copart.com/v1/AUTH_svc.pdoc00001/lpp/1225/8c3d6da1_ful.jpg',
    ],
  },
}

/**
 * IAAI — 2026 Toyota Corolla LE. Specs ricas y completas, incluye
 * `secondary_damage`/`body_style` presentes (a diferencia de los dos casos
 * Copart) y `media.items` con entradas de video/vr360 mezcladas con
 * imágenes (shape real observado).
 */
export const IAAI_RICH: ApibaraVehicle = {
  platform: 'iaai',
  lot_number: '45364479',
  vin: '5YFB4MDE3TP425944',
  title: '2026 TOYOTA COROLLA LE',
  year: 2026,
  make: 'TOYOTA',
  model: 'COROLLA',
  type: 'AUTOMOBILE',
  auction: { state: 'open', auction_at: '2026-09-01T13:30:00+00:00' },
  pricing: { current_bid_usd: 2800, buy_now_usd: null },
  location: { display: 'Dundalk (MD)' },
  condition: {
    run_condition: { value: 'RUNS AND DRIVES' },
    has_key: true,
    primary_damage: 'Rear',
    secondary_damage: 'Left Rear',
  },
  odometer: { mi: 6458, km: 10393 },
  vehicle_specs: {
    exterior_color: 'Silver',
    engine: { raw: '2.0L I-4 DI, DOHC, VVT, 169HP' },
    transmission: 'Automatic',
    fuel_type: 'Gasoline',
    drive_type: 'Front Wheel Drive',
    body_style: 'Sedan',
  },
  sale_document: { name: 'SALVAGE - GREATER THAN 75% - REPAIRABLE' },
  media: {
    thumbs: [
      'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=400&height=300',
    ],
    items: [
      {
        type: 'image',
        thumb:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=400&height=300',
        large:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I1&width=845&height=633',
      },
      {
        type: 'image',
        thumb:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I2&width=400&height=300',
        large:
          'https://vis.iaai.com/resizer?imageKeys=45862440~SID~I2&width=845&height=633',
      },
      {
        type: 'video',
        url: 'https://mediaretriever.iaai.com/api/EngineVideoRetriever?partitionKey=45862440&Tenant=iaai',
      },
      {
        type: 'vr360',
        url: 'https://vis.iaai.com/Home/ThreeSixtyView?keys=SID-45862440~STP-1~INT-1&iframeview=true',
      },
    ],
  },
}

// Derivadas de COPART_RICH para los casos de VIN del e2e (no son grabadas: se
// rotulan así para que nadie las tome por una respuesta real). Distinto lote
// para que cada caso tenga su propio vehículo guardado.

/** COPART_RICH sin VIN (lote 51015257): un scrape que no trae VIN. */
export const COPART_NO_VIN: ApibaraVehicle = {
  ...COPART_RICH,
  lot_number: '51015257',
  vin: '',
}

/** COPART_RICH con otro VIN (lote 51015258): un scrape que cambia el VIN guardado. */
export const COPART_OTHER_VIN: ApibaraVehicle = {
  ...COPART_RICH,
  lot_number: '51015258',
  vin: '1GYS4KEF1ER999999',
}
