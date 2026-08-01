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
export type LeadOrigin = Enums<'lead_origin'>
export type CatalogFuelType = Enums<'catalog_fuel_type'>
export type FollowUpType = Enums<'follow_up_type'>
export type FollowUpVisibility = Enums<'follow_up_visibility'>
export type FollowUpStatus = Enums<'follow_up_status'>
export type PaymentMethod = Enums<'payment_method'>
export type NotificationType = Enums<'notification_type'>
export type LogAction = Enums<'log_action'>
export type SaleStatus = Enums<'sale_status'>

// ── Tablas ────────────────────────────────────────────────────────────────────
export type Profile = Tables<'profiles'>
export type AppSettings = Tables<'app_settings'>
export type Vehicle = Tables<'vehicles'>
export type VehicleState = Tables<'vehicle_states'>
export type VehicleStateTransition = Tables<'vehicle_state_transitions'>
export type VehicleStateHistory = Tables<'vehicle_state_history'>
export type Lead = Tables<'leads'>
export type LeadAdvisor = Tables<'lead_advisors'>
export type LeadPhone = Tables<'lead_phones'>
export type LeadTag = Tables<'lead_tags'>
export type LeadTagAssignment = Tables<'lead_tag_assignments'>
export type FollowUp = Tables<'follow_ups'>
export type VehicleFollowUp = Tables<'vehicle_follow_ups'>
export type EventRow = Tables<'events'>
export type EventRecipient = Tables<'event_recipients'>
export type VehicleLead = Tables<'vehicle_leads'>
export type VehiclePayment = Tables<'vehicle_payments'>
export type VehicleInterest = Tables<'vehicle_interests'>
export type NotificationRow = Tables<'notifications'>
export type CatalogCategory = Tables<'catalog_categories'>
export type CatalogVehicle = Tables<'catalog_vehicles'>
export type CatalogVehicleImage = Tables<'catalog_vehicle_images'>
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

// ── Directorio de contactos ────────────────────────────────────────────────
export type ContactCategory = Tables<'contact_categories'>
export type ContactCompany = Tables<'contact_companies'>
export type ContactPerson = Tables<'contact_people'>
export type ContactCompanyCategory = Tables<'contact_company_categories'>
export type ContactPersonCategory = Tables<'contact_person_categories'>

// ── Ventas / ficha de cliente ──────────────────────────────────────────────
export type Sale = Tables<'sales'>

// ── Ayudas estáticas (impuestos / transporte) ──────────────────────────────
export type TaxVehicleType = Tables<'tax_vehicle_types'>
export type TaxIceBracket = Tables<'tax_ice_brackets'>
export type TransportRoute = Tables<'transport_routes'>
export type TransportRate = Tables<'transport_rates'>

// ── Logística ───────────────────────────────────────────────────────────────
export type DocumentType = Tables<'document_types'>
export type ExpenseCategory = Tables<'expense_categories'>
export type VehicleDocument = Tables<'vehicle_documents'>
export type VehicleExpense = Tables<'vehicle_expenses'>
export type VehicleStateRequirement = Tables<'vehicle_state_requirements'>
export type CustomsDeclaration = Tables<'customs_declarations'>
export type CustomsDeclarationVehicle = Tables<'customs_declaration_vehicles'>

// Quote: constants_snapshot y china_snapshot se usan como Record en el código
export type Quote = Omit<
  Tables<'quotes'>,
  'constants_snapshot' | 'china_snapshot'
> & {
  constants_snapshot: Record<string, unknown> | null
  china_snapshot: Record<string, unknown> | null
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
  'id' | 'full_name' | 'type' | 'created_by' | 'created_at' | 'updated_at'
> & {
  id: string
  full_name: string
  type: LeadType
  created_by: string
  created_at: string
  updated_at: string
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
