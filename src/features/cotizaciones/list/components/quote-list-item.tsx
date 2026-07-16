// Módulo de compatibilidad: preserva las rutas de import históricas que usan
// otras features (`share/`, `vehiculos/`) y las páginas del dashboard. Las
// definiciones viven en sus módulos propios.
export type { QuoteWithLinks } from '@/features/cotizaciones/types'
export { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
export { buildExportData } from '@/features/cotizaciones/list/lib/export-data'
