/**
 * Normaliza el combustible scrapeado: Copart usa "Gas" para gasolina.
 *
 * Vive fuera de los módulos `'use server'` (que solo pueden exportar funciones
 * async) para que lo compartan `actions.ts` y `vehicle-crud.ts`.
 */
export const normFuel = (v: string | null) =>
  v?.toLowerCase() === 'gas' ? 'gasolina' : v
