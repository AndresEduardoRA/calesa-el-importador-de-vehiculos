// Alias y tipos derivados sobre los tipos generados en ./database.generated.ts.
// Este archivo NO se sobreescribe al correr `pnpm gen:types` — solo
// database.generated.ts se regenera. Agregar acá los alias de conveniencia.
export * from './database.generated'
import type { Tables, Enums } from './database.generated'

// ── Enums ─────────────────────────────────────────────────────────────────────
export type UserRole = Enums<'user_role'>
export type EventVisibility = Enums<'event_visibility'>
export type TransmissionType = Enums<'transmission_type'>
export type LeadType = Enums<'lead_type'>
/**
 * `leads.origin` es `text` con FK a `lead_origins.key` (catálogo
 * administrable, ver `LeadOriginRow`) — ya no es un enum de Postgres. Mismo
 * criterio que `QuoteKind`/`ImportSource`: texto validado en la BD, no un
 * enum, así que el tipo es la unión abierta `string`.
 */
export type LeadOrigin = string
export type CatalogFuelType = Enums<'catalog_fuel_type'>
export type CatalogDrivetrain = Enums<'catalog_drivetrain'>
export type CatalogBodyStyle = Enums<'catalog_body_style'>
export type FollowUpType = Enums<'follow_up_type'>
export type FollowUpVisibility = Enums<'follow_up_visibility'>
export type FollowUpStatus = Enums<'follow_up_status'>
export type FollowUpDetailFormat = Enums<'follow_up_detail_format'>
export type PaymentMethod = Enums<'payment_method'>
export type NotificationType = Enums<'notification_type'>
export type LogAction = Enums<'log_action'>
export type SaleStatus = Enums<'sale_status'>
export type AuctionPlatform = Enums<'auction_platform'>

// ── RBAC dinámico ─────────────────────────────────────────────────────────────
// Convención de nombres: prefijo `Rbac` para las 4 tablas del modelo dinámico
// (docs/rbac/00-diseno-rbac.md §4.1). NO se usan `Role`/`Permission` a secas
// porque `UserRole` ya está tomado por el alias del ENUM `public.user_role`
// —el modelo VIEJO, que sigue vivo en `profiles.role` como espejo del rol
// primario hasta la Fase 9— y dos tipos con nombres parecidos para dos modelos
// distintos es exactamente la confusión que esta migración existe para cerrar.
// El prefijo dice "esto es del sistema de roles dinámico" de un vistazo.
export type RbacRole = Tables<'roles'>
export type RbacPermission = Tables<'permissions'>
export type RbacRolePermission = Tables<'role_permissions'>
export type RbacUserRole = Tables<'user_roles'>

/**
 * Las claves del catálogo `public.permissions`. Es una unión de literales a
 * propósito: `getEffectivePermissions()` devuelve un `ReadonlySet<PermissionKey>`,
 * así que un `.has('logistcs.expense.write')` no compila.
 *
 * El catálogo es FIJO POR CÓDIGO (§4.6): una clave nueva llega por migración
 * junto con la política que la consulta. Al agregarla allá, agregala acá.
 */
export type PermissionKey =
  | 'logistics.document.write'
  | 'logistics.expense.write'
  | 'logistics.transport.write'
  | 'logistics.bodywork.write'
  | 'logistics.customs.write'
  | 'logistics.catalog.write'
  | 'logistics.margin.read'
  | 'logistics.state_config.write'
  | 'logistics.state.transition.any'
  | 'logistics.read.all'
  | 'logistics.section.read'
  | 'rbac.role.read'
  | 'rbac.role.write'
  | 'rbac.user_role.write'
  | 'parts.project.read'
  | 'parts.project.write'
  | 'parts.item.advance'
  | 'parts.document.write'
  | 'parts.cost.read'
  | 'parts.cost.write'
  | 'parts.quote.write'
  | 'parts.quote_config.write'
  | 'parts.catalog.write'
  | 'flows.parts.write'
  | 'flows.china.write'
  | 'china.unit.read'
  | 'china.unit.write'
  | 'china.unit.advance'
  | 'china.document.write'
  | 'china.catalog.write'
  | 'vehicles.showcase.write'

// ── Tablas ────────────────────────────────────────────────────────────────────
export type Profile = Tables<'profiles'>
export type AppSettings = Tables<'app_settings'>
export type WebSettings = Tables<'web_settings'>
export type WebFaq = Tables<'web_faqs'>
export type WebArticle = Tables<'web_articles'>
export type WebArticleCategory = Tables<'web_article_categories'>
export type WebTestimonial = Tables<'web_testimonials'>
export type Vehicle = Tables<'vehicles'>
export type VehicleState = Tables<'vehicle_states'>
export type VehicleStateTransition = Tables<'vehicle_state_transitions'>
export type VehicleStateHistory = Tables<'vehicle_state_history'>
export type Lead = Tables<'leads'>
export type LeadOriginRow = Tables<'lead_origins'>
export type LeadFavorite = Tables<'lead_favorites'>
export type LeadAdvisor = Tables<'lead_advisors'>
export type LeadPhone = Tables<'lead_phones'>
export type LeadTag = Tables<'lead_tags'>
export type LeadTagAssignment = Tables<'lead_tag_assignments'>
export type FollowUp = Tables<'follow_ups'>
export type VehicleFollowUp = Tables<'vehicle_follow_ups'>
export type EventRow = Tables<'events'>
export type EventRecipient = Tables<'event_recipients'>
/**
 * Fila de la vista `events_agenda` (20260904080000): los eventos que van en la
 * agenda personal, o sea `events` SIN la rama `can_access_event` de
 * `"events: leer"` (la que existe para abrir la ficha de un evento en el chat,
 * no para meterlo en el calendario de todos los miembros de la conversación).
 *
 * Es `EventRow` y no el `Tables<'events_agenda'>` generado a propósito: la
 * vista es un `SELECT e.*`, así que su forma es exactamente la de la tabla, y
 * el generador marca `| null` toda columna de vista porque no puede probar lo
 * contrario — mismo saneo que `ChatConversationSummary`.
 *
 * ⚠ `SELECT e.*` congela la lista de columnas en el momento del `CREATE VIEW`.
 * Si algún día se agrega una columna a `events`, hay que volver a correr el
 * `CREATE OR REPLACE VIEW` de esa migración o la vista se queda sin ella —
 * y este alias diría que está.
 */
export type AgendaEventRow = EventRow
export type VehicleLead = Tables<'vehicle_leads'>
export type VehiclePayment = Tables<'vehicle_payments'>
export type VehicleInterest = Tables<'vehicle_interests'>
export type NotificationRow = Tables<'notifications'>
export type CatalogCategory = Tables<'catalog_categories'>
export type CatalogVehicle = Tables<'catalog_vehicles'>
export type CatalogVehicleImage = Tables<'catalog_vehicle_images'>
export type CatalogVehicleFile = Tables<'catalog_vehicle_files'>
export type OfficeVehicle = Tables<'office_vehicles'>
export type OfficeVehicleImage = Tables<'office_vehicle_images'>
export type DealerVehicle = Tables<'dealer_vehicles'>
export type DealerVehicleImage = Tables<'dealer_vehicle_images'>
export type Port = Tables<'ports'>
export type Opportunity = Tables<'opportunities'>
export type OpportunityStateHistory = Tables<'opportunity_state_history'>
export type VehicleReservation = Tables<'vehicle_reservations'>
export type Pipeline = Tables<'pipelines'>
export type PipelineStage = Tables<'pipeline_stages'>
export type PipelineTransition = Tables<'pipeline_transitions'>
export type QuoteComment = Tables<'quote_comments'>
export type QuoteFavorite = Tables<'quote_favorites'>
export type QuoteReport = Tables<'quote_reports'>
export type QuoteAttachment = Tables<'quote_attachments'>
export type HelpLink = Tables<'help_links'>
export type VisitedItem = Tables<'visited_items'>

// ── Directorio de contactos ────────────────────────────────────────────────
export type ContactCategory = Tables<'contact_categories'>
export type ContactCompany = Tables<'contact_companies'>
export type ContactPerson = Tables<'contact_people'>
export type ContactCompanyCategory = Tables<'contact_company_categories'>
export type ContactPersonCategory = Tables<'contact_person_categories'>
// `relation`/`visibility` son `text` con CHECK, no enums de Postgres.
export type ContactCompanyRelation = 'intermediary' | 'company' | 'both'
export type ContactCompanyVisibility = 'private' | 'shared'

// ── Chat interno ────────────────────────────────────────────────────────────
export type ChatConversation = Tables<'chat_conversations'>
export type ChatConversationMember = Tables<'chat_conversation_members'>
export type ChatMessage = Tables<'chat_messages'>
export type Task = Tables<'tasks'>
// `kind` de las dos tablas es `text` con CHECK, no un enum de Postgres —
// mismo criterio que `ContactCompanyRelation`.
export type ChatConversationKind = 'group' | 'direct'
export type ChatMessageKind =
  'text' | 'event' | 'task' | 'vehicle' | 'lead' | 'quote'
// `tasks.status` NO estrena enum: es `follow_up_status`, el mismo tipo que
// `events.status`, así que `FollowUpStatus` (arriba) ya lo cubre.

// ── Editor de artes (share/editor) ──────────────────────────────────────────
// Fila cruda, con `doc: Json` sin parsear — el tipo de dominio con `doc` ya
// validado (`ShareTemplate`) vive en `features/share/editor/types.ts`.
export type ShareTemplateRow = Tables<'share_templates'>

// ── Ventas / ficha de cliente ──────────────────────────────────────────────
export type Sale = Tables<'sales'>

// ── Ayudas estáticas (impuestos / transporte / depreciación) ───────────────
export type TaxVehicleType = Tables<'tax_vehicle_types'>
export type TaxIceBracket = Tables<'tax_ice_brackets'>
export type TransportRoute = Tables<'transport_routes'>
export type TransportRate = Tables<'transport_rates'>
export type QuoteDepreciationFactor = Tables<'quote_depreciation_factors'>
// `total` es GENERATED ALWAYS AS (venta + transporte + grúa) STORED — el
// generador la tipa `number | null` porque Postgres no distingue una columna
// generada de una nullable, pero nunca es null en una fila ya insertada.
export type ChinaCommissionRate = Tables<'china_commission_rates'>

// ── Logística ───────────────────────────────────────────────────────────────
export type DocumentType = Tables<'document_types'>
export type ExpenseCategory = Tables<'expense_categories'>
export type VehicleDocument = Tables<'vehicle_documents'>
/** Una nota del bloc de un vehículo USA (S1). `history_id` ≠ null = la nota de un cambio de fase. */
export type VehicleNote = Tables<'vehicle_notes'>
export type VehicleNoteDocument = Tables<'vehicle_note_documents'>
/** La chapería de un vehículo USA (paso 2): presupuesto, moneda y chapista. Se escribe por `set_vehicle_bodywork`. */
export type VehicleBodywork = Tables<'vehicle_bodywork'>
/** `vehicle_payments.purpose` es `text` + CHECK: sólo los `'bodywork'` cuentan para la chapería. */
export type VehiclePaymentPurpose = 'vehicle' | 'bodywork'
export type VehicleExpense = Tables<'vehicle_expenses'>
export type VehicleStateRequirement = Tables<'vehicle_state_requirements'>
// `kind` es `text` + CHECK en la base (no un enum nativo), así que
// `pnpm gen:types` no la deriva sola. A5a de docs/repuestos-y-flujos.md §2.1; `wait`
// (una espera a una fase de otro flujo) desde E1 de docs/flujos-por-origen.md §3.2.
export type VehicleStateRequirementKind = 'document' | 'field' | 'wait'
export type CustomsDeclaration = Tables<'customs_declarations'>
export type CustomsDeclarationVehicle = Tables<'customs_declaration_vehicles'>
export type VehicleTransport = Tables<'vehicle_transport'>

// ── Repuestos: el flujo (B2a de docs/repuestos-y-flujos.md) ─────────────────
// Cuatro tablas propias, no columnas de las de vehículos (§1.2). `kind` es
// `text` + CHECK, igual que en `vehicle_state_requirements`.
export type PartState = Tables<'part_states'>
export type PartStateTransition = Tables<'part_state_transitions'>
export type PartStateRequirement = Tables<'part_state_requirements'>
export type PartStateAllowedRole = Tables<'part_state_allowed_roles'>
export type PartDocumentType = Tables<'part_document_types'>

// ── China: el flujo (C1) y sus unidades (C2) de docs/flujos-por-origen.md ────
// Cuatro tablas propias del flujo, gemelas de las de Repuestos. `kind` es `text` +
// CHECK (`document | field | wait`; el documento llegó con C5).
export type ChinaUnitState = Tables<'china_unit_states'>
export type ChinaUnitStateTransition = Tables<'china_unit_state_transitions'>
export type ChinaUnitStateRequirement = Tables<'china_unit_state_requirements'>
export type ChinaUnitStateAllowedRole = Tables<'china_unit_state_allowed_roles'>
// Lo que recorre el flujo: la unidad (un vehículo físico vendido en una cotización China
// final), su transporte 1:1, su historial de fases y cuántas unidades cubre una venta
// (`china_quote_units`; sin fila vale 1).
export type ChinaUnit = Tables<'china_units'>
export type ChinaUnitTransport = Tables<'china_unit_transport'>
export type ChinaUnitStateHistory = Tables<'china_unit_state_history'>
export type ChinaQuoteUnits = Tables<'china_quote_units'>
// Documentos de la unidad (C5): su catálogo propio de tipos (decisión #6 de §14) y los archivos,
// gemelos de `part_document_types` y `part_item_documents`.
export type ChinaDocumentType = Tables<'china_document_types'>
export type ChinaUnitDocument = Tables<'china_unit_documents'>
export type PartProject = Tables<'part_projects'>
export type PartItem = Tables<'part_items'>
export type PartItemDocument = Tables<'part_item_documents'>
export type PartItemStateHistory = Tables<'part_item_state_history'>
export type PartItemNote = Tables<'part_item_notes'>
// B7: lo que se pagó y lo que cobró el cliente. Son COSTOS: se leen sólo con
// `parts.cost.read` (docs/repuestos-y-flujos.md §6.5, §6.7).
export type PartPurchase = Tables<'part_purchases'>
export type PartProjectPayment = Tables<'part_project_payments'>
// B10: las cotizaciones de repuestos y los tamaños de caja de su configuración. Las cotizaciones
// LLEVAN costos: se leen con `parts.quote.write` o `parts.cost.read` (§5.1, §6.7).
export type PartQuote = Tables<'part_quotes'>
export type PartQuoteLine = Tables<'part_quote_lines'>
export type PartBoxSize = Tables<'part_box_sizes'>
/** La moneda de un monto de repuestos (decisión #9, §14): cada monto lleva la suya. */
export type PartCurrency = 'USD' | 'BOB'
export type PartStateRequirementKind = 'document' | 'field'

// Quote: constants_snapshot y china_snapshot se usan como Record en el código
export type Quote = Omit<
  Tables<'quotes'>,
  'constants_snapshot' | 'china_snapshot'
> & {
  constants_snapshot: Record<string, unknown> | null
  china_snapshot: Record<string, unknown> | null
}

/**
 * `quotes.kind` es `text` con CHECK en la BD, así que el tipo generado lo da
 * como `string`. Este estrechamiento es la única fuente del vocabulario:
 * `china/types.ts` lo reexporta como `ChinaKind` en vez de repetir la unión.
 */
export type QuoteKind = 'preliminary' | 'final'

/**
 * `quotes.import_source` es `text` con CHECK en la BD (`quotes_import_source_check`,
 * ampliado a tres valores en 20260821120000 y a cuatro en 20261030120000), así que el tipo generado lo da como
 * `string`. Mismo criterio que `QuoteKind`: este estrechamiento es la única fuente
 * del vocabulario, y `components/quote-config-header.tsx`, `share/editor/types.ts`
 * y `lib/quote-validation.ts` lo importan en vez de repetir la unión — que es
 * justo lo que hacían antes, y por eso agregar un origen tocaba tres archivos.
 *
 * - `usa`    — importación desde subasta USA (motor `build-quote-usa`).
 * - `china`  — importación desde China (motor `build-quote-china`).
 * - `office` — venta en plaza a precio cerrado (motor `build-quote-office`):
 *   precio acordado − descuento, sin GA/IVA/ICE ni flete.
 * - `dealer` — Compra dealer USA (motor `build-quote-dealer`, 20261030120000):
 *   un vehículo comprado a un dealer en EE. UU., sin vehículo vinculado y sólo
 *   preventa.
 */
export type ImportSource = 'usa' | 'china' | 'office' | 'dealer'

// QuoteRevision: `changes` es el diff { campo: { from, to } } que escribe el
// trigger `log_quote_revision`; se recorre con Object.entries en el drawer.
export type QuoteRevision = Omit<Tables<'quote_revisions'>, 'changes'> & {
  changes: Record<string, { from: unknown; to: unknown }>
}

export type QuoteInvoice = Tables<'quote_invoices'>
export type InvoiceCounter = Tables<'invoice_counters'>

/**
 * `quote_formula_versions.status`. `text` con CHECK en la BD
 * (`qfv_status_chk`), así que el tipo generado lo da como `string` — mismo
 * criterio que `QuoteKind`/`ImportSource`.
 */
export type QuoteFormulaStatus = 'draft' | 'published' | 'archived'

/**
 * Una versión de la fórmula de cotización (`quote_formula_versions`), una
 * serie por `import_source`. `params`/`flags` se usan como `Record` en el
 * código, igual que `constants_snapshot` en `Quote`.
 */
export type QuoteFormulaVersion = Omit<
  Tables<'quote_formula_versions'>,
  'import_source' | 'status' | 'params' | 'flags'
> & {
  import_source: ImportSource
  status: QuoteFormulaStatus
  params: Record<string, number>
  flags: Record<string, unknown>
}

/**
 * `quote_card_template_versions.status`. `text` con CHECK en la BD
 * (`qctv_status_chk`), así que el tipo generado lo da como `string` — mismo
 * criterio que `QuoteFormulaStatus`.
 */
export type QuoteCardTemplateStatus = 'draft' | 'published' | 'archived'

/**
 * Una versión de la plantilla de tarjeta de cotización
 * (`quote_card_template_versions`), una serie por `import_source`,
 * independiente de `QuoteFormulaVersion` (docs/plantillas-cotizacion.md
 * §2.1: fórmula versiona parámetros de cálculo, plantilla versiona
 * presentación). `definition` es `QuoteCardDefinition`
 * (`share/quote-card-definition.ts`) recién desde la etapa 3 de ese
 * documento — hasta entonces, `Record<string, unknown>`.
 */
export type QuoteCardTemplateVersion = Omit<
  Tables<'quote_card_template_versions'>,
  'import_source' | 'status' | 'definition'
> & {
  import_source: ImportSource
  status: QuoteCardTemplateStatus
  definition: Record<string, unknown>
}

// AuditLog: old_data/new_data se usan como Record (Object.keys, indexación)
export type AuditLog = Omit<Tables<'audit_logs'>, 'old_data' | 'new_data'> & {
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
}

// ── Vista quote_picker_vehicles ────────────────────────────────────────────────
// Vehículos + last_quoted_at (última cotización) y auction_sort_at (cierre de
// subasta unificado) para el selector del cotizador. Ver la migración
// supabase/migrations/*_quote_picker_vehicles.sql.
export type QuotePickerRow = Tables<'quote_picker_vehicles'>

// ── Vista leads_safe ──────────────────────────────────────────────────────────
export type LeadSafe = Omit<
  Tables<'leads_safe'>,
  | 'id'
  | 'full_name'
  | 'type'
  | 'created_by'
  | 'created_at'
  | 'updated_at'
  | 'is_struck_by_me'
  | 'is_favorite_by_me'
> & {
  id: string
  full_name: string
  type: LeadType
  created_by: string
  created_at: string
  updated_at: string
  /** EXISTS correlacionado a auth.uid(): nunca null pese al tipo generado. */
  is_struck_by_me: boolean
  is_favorite_by_me: boolean
}

// ── Vista chat_conversation_summaries ───────────────────────────────────────
// "Mis conversaciones" para el sidebar del chat, ver
// supabase/migrations/20260904040000_chat_conversation_summaries.sql.
export type ChatConversationSummary = Omit<
  Tables<'chat_conversation_summaries'>,
  | 'id'
  | 'kind'
  | 'is_everyone'
  | 'created_by'
  | 'created_at'
  | 'last_activity_at'
  | 'unread_count'
> & {
  id: string
  kind: ChatConversationKind
  is_everyone: boolean
  created_by: string
  created_at: string
  /** `COALESCE(last_msg.created_at, c.created_at)`: nunca null. */
  last_activity_at: string
  /** `COALESCE(..., 0)`: nunca null pese al tipo generado. */
  unread_count: number
}

// ── Tipos RPC ─────────────────────────────────────────────────────────────────
export type LeadPhones = {
  primary: string
  full_access: boolean
  aux: { id: string; phone: string; label: string | null }[]
}

export type VehicleEstimate = {
  total_usd: number
  total_usd_blue: number
  total_bob: number
  total_unified: number
  kind: string
  quote_id: string | null
}

/** Lo que devuelve `update_dealer_quote_pair` (jsonb): los ids de la pareja por
 * contenedor y el `updated_at` nuevo, como string (un `Date` pierde los
 * microsegundos y el siguiente guardado volvería con 409). */
export interface UpdateDealerQuotePairResult {
  ids: Record<'20' | '40', string>
  updated_at: string
}

export type OpportunityStatus = 'open' | 'won' | 'lost' | 'cancelled'

export interface Analytics {
  period: { from: string; to: string }
  leads: { total: number; prospects: number; clients: number; new: number }
  leads_by_state:
    | { state_id: string; state_name: string; color: string; count: number }[]
    | null
  opportunities: {
    total: number
    open: number
    won: number
    lost: number
    new: number
  }
  opportunities_by_state:
    | { state_id: string; state_name: string; color: string; count: number }[]
    | null
  vehicles: { total: number; with_lead: number; new: number }
  vehicles_by_state:
    | { state_id: string; state_name: string; color: string; count: number }[]
    | null
  payments: {
    count: number
    total_usd: number
    total_bob: number
    confirmed: number
    pending: number
  }
  follow_ups: { total: number; period: number; pending_reminders: number }
  quotes: { total: number; period: number }
  advisors:
    | {
        id: string
        name: string
        leads_total: number
        follow_ups_period: number
        payments_period: number
      }[]
    | null
}

export type TeamInvitation = Tables<'team_invitations'>
