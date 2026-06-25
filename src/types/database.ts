/**
 * Tipos de base de datos derivados de los tipos generados por Supabase.
 * Para regenerar: supabase gen types typescript > src/types/supabase.ts
 */
export type { Database, Json } from "./supabase";
import type { Tables, Enums } from "./supabase";

// ── Enums ─────────────────────────────────────────────────────────────────────
export type UserRole       = Enums<"user_role">;
export type EventVisibility = Enums<"event_visibility">;
export type TransmissionType = Enums<"transmission_type">;
export type LeadType       = Enums<"lead_type">;
export type FollowUpType   = Enums<"follow_up_type">;
export type FollowUpVisibility = Enums<"follow_up_visibility">;
export type FollowUpStatus = Enums<"follow_up_status">;
export type PaymentMethod  = Enums<"payment_method">;
export type NotificationType = Enums<"notification_type">;
export type LogAction      = Enums<"log_action">;

// ── Tablas ────────────────────────────────────────────────────────────────────
export type Profile         = Tables<"profiles">;
export type AppSettings     = Tables<"app_settings">;
export type Vehicle         = Tables<"vehicles">;
export type Lead            = Tables<"leads">;
export type LeadAdvisor     = Tables<"lead_advisors">;
export type LeadPhone       = Tables<"lead_phones">;
export type LeadTag         = Tables<"lead_tags">;
export type LeadTagAssignment = Tables<"lead_tag_assignments">;
export type FollowUp        = Tables<"follow_ups">;
export type VehicleFollowUp = Tables<"vehicle_follow_ups">;
export type EventRow        = Tables<"events">;
export type EventRecipient  = Tables<"event_recipients">;
export type VehicleLead     = Tables<"vehicle_leads">;
export type VehiclePayment  = Tables<"vehicle_payments">;
export type VehicleInterest = Tables<"vehicle_interests">;
export type NotificationRow = Tables<"notifications">;

// lead_states y vehicle_states tienen la misma forma
// export type StateRow        = Tables<"lead_states">;
// export type StateTransition = Tables<"lead_state_transitions">;
// export type StateHistory    = Tables<"lead_state_history">;

// Quote: constants_snapshot y china_snapshot se usan como Record en el código
export type Quote = Omit<Tables<"quotes">, "constants_snapshot" | "china_snapshot"> & {
  constants_snapshot: Record<string, unknown> | null;
  china_snapshot: Record<string, unknown> | null;
};

export type CatalogCategory         = Tables<"catalog_categories">;
export type CatalogVehicle          = Tables<"catalog_vehicles">;

export type Port                    = Tables<"ports">;
export type Opportunity             = Tables<"opportunities">;
export type OpportunityStateHistory = Tables<"opportunity_state_history">;
export type VehicleReservation      = Tables<"vehicle_reservations">;

export type Pipeline           = Tables<"pipelines">;
export type PipelineStage      = Tables<"pipeline_stages">;
export type PipelineTransition = Tables<"pipeline_transitions">;

// AuditLog: old_data/new_data se usan como Record (Object.keys, indexación)
export type AuditLog = Omit<Tables<"audit_logs">, "old_data" | "new_data"> & {
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

// ── Vista leads_safe ──────────────────────────────────────────────────────────
// Los tipos generados para vistas son todos nullable aunque las columnas
// subyacentes tengan NOT NULL. Se corrigen los campos clave.
export type LeadSafe = Omit<
  Tables<"leads_safe">,
  "id" | "full_name" | "type" | "created_by" | "created_at" | "updated_at"
> & {
  id: string;
  full_name: string;
  type: LeadType;
  created_by: string;
  created_at: string;
  updated_at: string;
};

// ── Tipo de estado de oportunidad ─────────────────────────────────────────────
export type OpportunityStatus = "open" | "won" | "lost" | "cancelled";

// ── Tipos RPC (no están en el esquema) ───────────────────────────────────────
export type LeadPhones = {
  primary: string;
  full_access: boolean;
  aux: { id: string; phone: string; label: string | null }[];
};

export interface Analytics {
  period: { from: string; to: string };
  leads: { total: number; prospects: number; clients: number; new: number };
  leads_by_state: { state_id: string; state_name: string; color: string; count: number }[] | null;
  opportunities: { total: number; open: number; won: number; lost: number; new: number };
  opportunities_by_state: { state_id: string; state_name: string; color: string; count: number }[] | null;
  vehicles: { total: number; with_lead: number; new: number };
  vehicles_by_state: { state_id: string; state_name: string; color: string; count: number }[] | null;
  payments: { count: number; total_usd: number; total_bob: number; confirmed: number; pending: number };
  follow_ups: { total: number; period: number; pending_reminders: number };
  quotes: { total: number; period: number };
  advisors:
    | { id: string; name: string; leads_total: number; follow_ups_period: number; payments_period: number }[]
    | null;
}
