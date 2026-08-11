import { createClient } from '@/lib/supabase/client'

/**
 * Fila de la lista de moderación: el reporte con su autor y la cotización a la
 * que pertenece (el listado colapsa las cotizaciones de un mismo vehículo, así
 * que un reporte del grupo puede no ser de la cotización abierta).
 */
export interface QuoteReportRow {
  id: string
  quote_id: string
  reason: string | null
  created_at: string
  reporter: { full_name: string | null; handle: string | null } | null
  quote: {
    id: string
    title: string | null
    vehicle: { name: string | null; lot: string | null } | null
  } | null
}

const SELECT = [
  'id, quote_id, reason, created_at',
  'reporter:profiles!reporter_id(full_name, handle)',
  'quote:quotes(id, title, vehicle:vehicles(name, lot))',
].join(', ')

/**
 * Reportes del grupo que representa el drawer: todas las cotizaciones del mismo
 * vehículo (el listado las colapsa en una card) o, sin vehículo vinculado, solo
 * la cotización abierta.
 *
 * La RLS decide qué se ve: admin/owner reciben todos los reportes; el resto,
 * solo los propios. El total autoritativo sigue siendo `quotes.reports_count`.
 */
export async function fetchQuoteReports({
  quoteId,
  vehicleId,
}: {
  quoteId: string
  vehicleId?: string | null | undefined
}): Promise<QuoteReportRow[]> {
  const supabase = createClient()

  // Paso 1: qué cotizaciones entran en el grupo.
  let quoteIds = [quoteId]
  if (vehicleId) {
    const { data } = await supabase
      .from('quotes')
      .select('id')
      .eq('vehicle_id', vehicleId)
    if (data && data.length > 0) {
      quoteIds = data.map((row) => row.id)
    }
  }

  // Paso 2: los reportes de esas cotizaciones.
  const { data } = await supabase
    .from('quote_reports')
    .select(SELECT)
    .in('quote_id', quoteIds)
    .order('created_at', { ascending: false })
    .returns<QuoteReportRow[]>()

  return data ?? []
}
