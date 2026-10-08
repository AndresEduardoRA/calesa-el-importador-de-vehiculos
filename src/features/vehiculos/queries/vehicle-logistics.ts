import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  getLogisticsContactNames,
  withContactOptionsFallback,
} from '@/features/logistica/queries/catalogs'
import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import { FLOW_STRUCTURE } from '@/features/configuracion/lib/flow-model'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from '@/features/logistica/queries/vehicle-field-facts'
import {
  approvedDocumentCounts,
  isDocumentRequirementCovered,
} from '@/features/logistica/lib/document-progress'
import { unmetWaitLabels } from '@/features/logistica/lib/vehicle-waits'
import {
  documentTypeExpiry,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'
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
  /** Vence al terminar ese día en La Paz; después no cuenta para pasar de fase (paso 4). */
  expires_on: string | null
  /** Si su TIPO vence y cómo (paso 5, del catálogo). `null` = el tipo no vence. */
  document_type_expiry: DocumentTypeExpiry | null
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
  /** Paso 5: si el tipo vence y cómo (del catálogo). Ausente o `null` = no vence. */
  documentTypeExpiry?: DocumentTypeExpiry | null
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
  /** stateId -> lo que falta para entrar (solo requisitos bloqueantes): documentos, después
   *  datos y, desde E2, esperas a repuestos —el mismo orden que el mensaje de la base—. */
  missingRequirementsByState: Record<string, string[]>
  /** stateId -> lo mismo SIN los documentos: los datos (con su etiqueta) y las esperas, que
   *  no se resuelven subiendo un archivo. La tarjeta de decisión y el paso guiado los
   *  muestran aparte de las filas de documento (E2). */
  missingNonDocumentByState: Record<string, string[]>
  /**
   * Las fases cuyo requisito de dato bloqueante FALTA y es el contenedor o la referencia de
   * embarque (las claves que gobierna «Se puede asignar contenedor»). Estructurado y aparte de
   * `missingNonDocumentByState` (que son etiquetas ya redactadas): la tarjeta «Avanzar» lo cruza con
   * la marca de la fase actual para explicar por qué no se puede cargar (H9). Opcional: ausente = ninguna.
   */
  missingContainerStateIds?: string[]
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
  missingNonDocumentByState: {},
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
    waitFactsByVehicle,
  ] = await Promise.all([
    supabase
      .from('vehicle_documents')
      .select(
        'id, document_type_id, status, storage_path, filename, mime_type, size_bytes, issued_at, received_at, expires_on, reviewed_at, notes, created_at, is_client_visible, document_type:document_types(name, is_client_visible_allowed, expiry_mode, default_validity_days, expiry_warn_days)',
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
        'state_id, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, document_type:document_types(name, expiry_mode, default_validity_days, expiry_warn_days)',
      )
      .eq('kind', 'document'),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, field_key, threshold_pct')
      .eq('kind', 'field')
      .eq('is_blocking', true),
    getVehicleFieldFacts(supabase, [vehicleId]),
    // E2: las esperas de ESTE vehículo a sus repuestos (sólo números, con el gate de la ficha).
    getVehicleWaitFacts(supabase, [vehicleId]),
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
        expires_on: d.expires_on,
        document_type_expiry: documentTypeExpiry(docType),
        reviewed_at: d.reviewed_at,
        notes: d.notes,
        created_at: d.created_at,
        is_client_visible: d.is_client_visible,
        signedUrl,
      }
    }),
  )

  // Aprobados por tipo, no sólo presencia: un requisito se cubre por cantidad
  // (`isDocumentRequirementCovered`), igual que lo evalúa la base.
  const approvedCounts = approvedDocumentCounts(docsRaw)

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
      isDocumentRequirementCovered(
        { minFiles: req.min_files, maxFiles: req.max_files },
        approvedCounts.get(req.document_type_id) ?? 0,
      )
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
  const missingNonDocumentByState: Record<string, string[]> = {}
  const missingContainerStateIds = new Set<string>()
  const isFieldSet = fieldFactsByVehicle.get(vehicleId)
  for (const req of fieldRequirements ?? []) {
    if (
      req.field_key == null ||
      (isFieldSet?.(req.field_key, req.threshold_pct) ?? false)
    ) {
      continue
    }
    const label = flowFieldLabel(req.field_key)
    if (
      FLOW_STRUCTURE.usa.containerAssignment.fieldKeys.includes(req.field_key)
    ) {
      missingContainerStateIds.add(req.state_id)
    }
    const list = missingRequirementsByState[req.state_id] ?? []
    list.push(label)
    missingRequirementsByState[req.state_id] = list
    missingNonDocumentByState[req.state_id] = [
      ...(missingNonDocumentByState[req.state_id] ?? []),
      label,
    ]
  }

  // E2: una espera bloqueante a repuestos con algún repuesto en curso pendiente frena igual
  // que un documento o un dato. La lista trae sólo las que aplican a ESTE vehículo; el motivo
  // lo redactó la base. Después de los datos: el mismo orden que el mensaje del servidor.
  const waitFacts = waitFactsByVehicle.get(vehicleId)
  for (const stateId of new Set((waitFacts ?? []).map((w) => w.stateId))) {
    const labels = unmetWaitLabels(waitFacts, stateId)
    if (labels.length === 0) {
      continue
    }
    missingRequirementsByState[stateId] = [
      ...(missingRequirementsByState[stateId] ?? []),
      ...labels,
    ]
    missingNonDocumentByState[stateId] = [
      ...(missingNonDocumentByState[stateId] ?? []),
      ...labels,
    ]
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
      documentTypeExpiry: documentTypeExpiry(docType),
    })
    requirementsByState[req.state_id] = list
  }

  // `contact_companies` se lee por ROL: para quien entra a la logística por
  // clave (H11) el embed del proveedor viene vacío. Se completan los nombres
  // que falten, y el desplegable del formulario, con las dos RPC de sólo id y
  // nombre (`logistica/queries/catalogs`).
  const missingCompanyIds = (expenses ?? []).flatMap((e) => {
    const company = Array.isArray(e.contact_company)
      ? e.contact_company[0]
      : e.contact_company
    return e.contact_company_id && !company?.name ? [e.contact_company_id] : []
  })
  const [contactNames, contactOptions] = await Promise.all([
    getLogisticsContactNames(missingCompanyIds),
    withContactOptionsFallback(contactCompanies ?? []),
  ])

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
      contact_company_name:
        company?.name ??
        (e.contact_company_id
          ? (contactNames.get(e.contact_company_id) ?? null)
          : null),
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
    contactCompanies: contactOptions,
    missingRequirementsByState,
    missingNonDocumentByState,
    missingContainerStateIds: [...missingContainerStateIds],
    requirementsByState,
    pendingReviewCount: docsRaw.filter((d) => d.status === 'uploaded').length,
  }
}
