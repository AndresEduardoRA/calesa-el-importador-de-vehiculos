import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import { getVehicleFieldFacts } from '@/features/logistica/queries/vehicle-field-facts'
import type { DocumentType, ExpenseCategory } from '@/types/database'

const BUCKET = 'vehicle-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

export interface VehicleDocumentRow {
  id: string
  document_type_id: string
  document_type_name: string
  document_type_client_visible_allowed: boolean
  status: string
  storage_path: string | null
  filename: string | null
  mime_type: string | null
  size_bytes: number | null
  issued_at: string | null
  received_at: string | null
  reviewed_at: string | null
  notes: string | null
  created_at: string
  is_client_visible: boolean
  signedUrl: string | null
}

export interface VehicleDocumentRequirement {
  documentTypeId: string
  documentTypeName: string
  isBlocking: boolean
  /** A6: cantidad mínima de archivos aprobados y vivos (default 1). */
  minFiles: number
  /** A6: tope de archivos aprobados y vivos. `null` = sin tope. */
  maxFiles: number | null
  /** A6: subconjunto del bucket `vehicle-files`. `null` = lo que acepte el bucket. */
  allowedMimeTypes: string[] | null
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
  /** stateId -> tipos esperados en esa etapa (bloqueantes y no bloqueantes),
   *  aprobados o no. Alimenta el checklist (`DocumentChecklistPanel`); a
   *  diferencia de `missingRequirementsByState` no filtra por `is_blocking`. */
  requirementsByState: Record<string, VehicleDocumentRequirement[]>
  /** Documentos con status = 'uploaded', esperando aprobar o rechazar. */
  pendingReviewCount: number
}

const EMPTY: VehicleLogisticsData = {
  hasAccess: false,
  documents: [],
  expenses: [],
  documentTypes: [],
  expenseCategories: [],
  contactCompanies: [],
  missingRequirementsByState: {},
  requirementsByState: {},
  pendingReviewCount: 0,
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
    { data: fieldRequirements },
    fieldFactsByVehicle,
  ] = await Promise.all([
    supabase
      .from('vehicle_documents')
      .select(
        'id, document_type_id, status, storage_path, filename, mime_type, size_bytes, issued_at, received_at, reviewed_at, notes, created_at, is_client_visible, document_type:document_types(name, is_client_visible_allowed)',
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
      .select(
        'state_id, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, document_type:document_types(name)',
      )
      .eq('kind', 'document'),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, field_key')
      .eq('kind', 'field')
      .eq('is_blocking', true),
    getVehicleFieldFacts(supabase, [vehicleId]),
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
        document_type_client_visible_allowed:
          docType?.is_client_visible_allowed ?? false,
        status: d.status,
        storage_path: d.storage_path,
        filename: d.filename,
        mime_type: d.mime_type,
        size_bytes: d.size_bytes,
        issued_at: d.issued_at,
        received_at: d.received_at,
        reviewed_at: d.reviewed_at,
        notes: d.notes,
        created_at: d.created_at,
        is_client_visible: d.is_client_visible,
        signedUrl,
      }
    }),
  )

  const approvedTypeIds = new Set(
    docsRaw
      .filter((d) => d.status === 'approved')
      .map((d) => d.document_type_id),
  )

  // `missingRequirementsByState` alimenta `blockedReasons` (StateChanger,
  // LogisticsStepper): solo requisitos bloqueantes, mismo criterio de siempre
  // — un requisito no bloqueante nunca debe leerse como motivo de bloqueo real.
  const missingRequirementsByState: Record<string, string[]> = {}
  for (const req of requirements ?? []) {
    // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
    // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
    if (
      req.document_type_id == null ||
      !req.is_blocking ||
      approvedTypeIds.has(req.document_type_id)
    ) {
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

  // A5b: un requisito de dato bloqueante no satisfecho frena igual que uno
  // documental — mismo lugar (missingRequirementsByState alimenta los mismos
  // blockedReasons), docs/repuestos-y-flujos.md §2.2.
  const isFieldSet = fieldFactsByVehicle.get(vehicleId)
  for (const req of fieldRequirements ?? []) {
    if (req.field_key == null || (isFieldSet?.(req.field_key) ?? false)) {
      continue
    }
    const list = missingRequirementsByState[req.state_id] ?? []
    list.push(flowFieldLabel(req.field_key))
    missingRequirementsByState[req.state_id] = list
  }

  // `requirementsByState`: todos los requisitos (bloqueantes y no), aprobados
  // o no — el checklist decide el estado de cada fila cruzando esto con
  // `documents`.
  const requirementsByState: Record<string, VehicleDocumentRequirement[]> = {}
  for (const req of requirements ?? []) {
    // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
    // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
    if (req.document_type_id == null) {
      continue
    }
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const list = requirementsByState[req.state_id] ?? []
    list.push({
      documentTypeId: req.document_type_id,
      documentTypeName: docType?.name ?? 'Documento',
      isBlocking: req.is_blocking,
      minFiles: req.min_files,
      maxFiles: req.max_files,
      allowedMimeTypes: req.allowed_mime_types,
    })
    requirementsByState[req.state_id] = list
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
    requirementsByState,
    pendingReviewCount: docsRaw.filter((d) => d.status === 'uploaded').length,
  }
}
