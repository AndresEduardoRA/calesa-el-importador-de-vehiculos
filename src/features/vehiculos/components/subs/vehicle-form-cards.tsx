// Shim de compatibilidad: el formulario vive ahora en `../vehicle-form/`.
// Esta ruta se mantiene estable porque la importan otras features (cotizaciones:
// scraped-vehicle-modal y use-quote-wizard).
export { VehicleFormCards } from '../vehicle-form/vehicle-form-cards'
export type { VehicleFormDefaults } from '../vehicle-form/types'
