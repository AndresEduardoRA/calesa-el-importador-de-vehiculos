import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getVehicleActiveShipment } from '@/features/logistica/queries/shipments'
import { getVehicleActiveCustomsDeclaration } from '@/features/logistica/queries/customs'
import type { DocumentType, ExpenseCategory } from '@/types/database'

const BUCKET = 'vehicle-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

export interface VehicleDocumentRow {
  id: string
  document_type_id: string
  document_type_name: string
  status: string
  storage_path: string | null
  filename: string | null
  mime_type: string | null
  size_bytes: number | null
  issued_at: string | null
  received_at: string | null
  reviewed_at: string | null
  created_at: string
  signedUrl: string | null
}

export interface VehicleExpenseRow {
  id: string
  expense_category_id: string
  expense_category_name: string
  kind: string
  contact_company_id: string | null
  contact_company_name: string | null
  currency: string
  amount: number
  exchange_rate_applied: number | null
  amount_usd: number | null
  expense_date: string
  notes: string | null
}

export interface VehicleLogisticsData {
  /** false = RLS no dejó ver nada de este vehículo (no es "de este asesor"). */
  hasAccess: boolean
  documents: VehicleDocumentRow[]
  expenses: VehicleExpenseRow[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  /** stateId -> nombres de documento_type que faltan (solo requisitos bloqueantes). */
  missingRequirementsByState: Record<string, string[]>
  /** Documentos con status = 'uploaded', esperando aprobar o rechazar. */
  pendingReviewCount: number
  /** Embarque activo al que consolida este vehículo, si hay (ver `logistica`). */
  activeShipment: { id: string; reference: string | null } | null
  /** Declaración aduanera activa que ampara este vehículo, si hay. */
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
}

const EMPTY: VehicleLogisticsData = {
  hasAccess: false,
  documents: [],
  expenses: [],
  documentTypes: [],
  expenseCategories: [],
  contactCompanies: [],
  missingRequirementsByState: {},
  pendingReviewCount: 0,
  activeShipment: null,
  activeCustomsDeclaration: null,
}

/**
 * Documentos, gastos y catálogos de logística de un vehículo, en un solo
 * bundle server-side — mismo criterio que `getVehicleDetailData` para
 * payments/interests/reservations: son listas acotadas por vehículo, no
 * paginan, así que no hace falta el patrón fetch-on-demand de
 * Cotizaciones/Seguimientos.
 *
 * La visibilidad por vehículo la resuelve RLS (`can_access_vehicle_logistics`)
 * en cada tabla; acá se llama la misma función explícitamente primero para
 * distinguir "el asesor no tiene acceso a este vehículo" (hasAccess = false)
 * de "el vehículo no tiene documentos/gastos todavía" (listas vacías) — sin
 * eso, ambos casos se ven idénticos desde el cliente.
 */
export async function getVehicleLogisticsData(
  vehicleId: string,
): Promise<VehicleLogisticsData> {
  const supabase = await createClient()

  const { data: access } = await supabase.rpc('can_access_vehicle_logistics', {
    p_vehicle_id: vehicleId,
  })
  if (access !== true) {
    return EMPTY
  }

  const [
    { data: documents },
    { data: expenses },
    { data: documentTypes },
    { data: expenseCategories },
    { data: contactCompanies },
    { data: requirements },
    activeShipment,
    activeCustomsDeclaration,
  ] = await Promise.all([
    supabase
      .from('vehicle_documents')
      .select(
        'id, document_type_id, status, storage_path, filename, mime_type, size_bytes, issued_at, received_at, reviewed_at, created_at, document_type:document_types(name)',
      )
      .eq('vehicle_id', vehicleId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('vehicle_expenses')
      .select(
        'id, expense_category_id, kind, contact_company_id, currency, amount, exchange_rate_applied, amount_usd, expense_date, notes, expense_category:expense_categories(name), contact_company:contact_companies(name)',
      )
      .eq('vehicle_id', vehicleId)
      .is('deleted_at', null)
      .order('expense_date', { ascending: false }),
    supabase
      .from('document_types')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<DocumentType[]>(),
    supabase
      .from('expense_categories')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<ExpenseCategory[]>(),
    supabase.from('contact_companies').select('id, name').order('name'),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, document_type_id, document_type:document_types(name)')
      .eq('is_blocking', true),
    getVehicleActiveShipment(vehicleId),
    getVehicleActiveCustomsDeclaration(vehicleId),
  ])

  const docsRaw = documents ?? []

  const documentsWithUrls: VehicleDocumentRow[] = await Promise.all(
    docsRaw.map(async (d) => {
      let signedUrl: string | null = null
      if (d.storage_path) {
        const { data } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(d.storage_path, SIGNED_URL_TTL_SECONDS)
        signedUrl = data?.signedUrl ?? null
      }
      const docType = Array.isArray(d.document_type)
        ? d.document_type[0]
        : d.document_type
      return {
        id: d.id,
        document_type_id: d.document_type_id,
        document_type_name: docType?.name ?? 'Documento',
        status: d.status,
        storage_path: d.storage_path,
        filename: d.filename,
        mime_type: d.mime_type,
        size_bytes: d.size_bytes,
        issued_at: d.issued_at,
        received_at: d.received_at,
        reviewed_at: d.reviewed_at,
        created_at: d.created_at,
        signedUrl,
      }
    }),
  )

  const approvedTypeIds = new Set(
    docsRaw
      .filter((d) => d.status === 'approved')
      .map((d) => d.document_type_id),
  )

  const missingRequirementsByState: Record<string, string[]> = {}
  for (const req of requirements ?? []) {
    if (approvedTypeIds.has(req.document_type_id)) {
      continue
    }
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const name = docType?.name ?? 'Documento'
    const list = missingRequirementsByState[req.state_id] ?? []
    list.push(name)
    missingRequirementsByState[req.state_id] = list
  }

  const expensesResolved: VehicleExpenseRow[] = (expenses ?? []).map((e) => {
    const cat = Array.isArray(e.expense_category)
      ? e.expense_category[0]
      : e.expense_category
    const company = Array.isArray(e.contact_company)
      ? e.contact_company[0]
      : e.contact_company
    return {
      id: e.id,
      expense_category_id: e.expense_category_id,
      expense_category_name: cat?.name ?? 'Sin categoría',
      kind: e.kind,
      contact_company_id: e.contact_company_id,
      contact_company_name: company?.name ?? null,
      currency: e.currency,
      amount: e.amount,
      exchange_rate_applied: e.exchange_rate_applied,
      amount_usd: e.amount_usd,
      expense_date: e.expense_date,
      notes: e.notes,
    }
  })

  return {
    hasAccess: true,
    documents: documentsWithUrls,
    expenses: expensesResolved,
    documentTypes: documentTypes ?? [],
    expenseCategories: expenseCategories ?? [],
    contactCompanies: contactCompanies ?? [],
    missingRequirementsByState,
    pendingReviewCount: docsRaw.filter((d) => d.status === 'uploaded').length,
    activeShipment,
    activeCustomsDeclaration,
  }
}
