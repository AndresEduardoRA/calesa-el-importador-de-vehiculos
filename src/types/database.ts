/**
 * Database types for the Importadora CRM schema (v1.1-fixed).
 *
 * In a real project you would generate this with:
 *   npm run gen:types
 * which runs `supabase gen types typescript`. This hand-written version
 * mirrors the consolidated schema so the app is fully typed out of the box.
 */

export type UserRole = "owner" | "admin" | "advisor";
export type EventVisibility = "private" | "public" | "selected";
export type TransmissionType = "automatic" | "manual" | "cvt" | "other";
export type LeadType = "prospect" | "client";
export type FollowUpType =
  | "meeting"
  | "call"
  | "whatsapp"
  | "email"
  | "visit"
  | "note"
  | "other";
export type FollowUpVisibility = "private" | "public";
export type FollowUpStatus = "pending" | "completed" | "cancelled";
export type PaymentMethod = "cash" | "transfer" | "card" | "check" | "other";
export type NotificationType =
  | "auction_ended"
  | "auction_ending_soon"
  | "vehicle_state_changed"
  | "lead_state_changed"
  | "lead_inactive"
  | "payment_confirmed"
  | "follow_up_reminder"
  | "lead_shared"
  | "general";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  handle: string | null;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  is_blocked: boolean;
  blocked_at: string | null;
  blocked_by: string | null;
  blocked_reason: string | null;
  created_at: string;
  updated_at: string;
  bio: string | null;
  address: string | null;
  website: string | null;
  social_fb: string | null;
  social_ig: string | null;
  social_tiktok: string | null;
  social_x: string | null;
  social_wa: string | null;
  social_yt: string | null;
}

export interface AppSettings {
  id: number;
  registration_open: boolean;
  quote_commission: number;
  quote_documentation: number;
  quote_official_dollar: number;
  quote_blue_dollar: number;
  quote_fees_percent: number;
  quote_transfer_percent: number;
  quote_gasoline_dp_factor: number;
  quote_sure_percent: number;
  quote_flete: number;
  quote_gto_pto: number;
  quote_gto_garage: number;
  quote_utility: number;
  quote_ga_percent: number;
  quote_iva_percent: number;
  quote_ice_percent: number;
  quote_policy_garage_invoice: number;
  quote_policy_agencia: number;
  quote_policy_gas_and_sao: number;
  quote_policy_sales_invoice: number;
  quote_policy_storage: number;
  quote_hybrid_export_cost: number;
  updated_at: string;
  updated_by: string | null;
}

export interface Vehicle {
  id: string;
  lot: string;
  name: string;
  price: number | null;
  year: number | null;
  transmission: TransmissionType | null;
  color: string | null;
  mileage: number | null;
  location: string | null;
  auction_note: string | null;
  image_url: string | null;
  image_url_2: string | null;
  image_url_3: string | null;
  image_url_4: string | null;
  image_url_5: string | null;
  auction_date: string | null;
  auction_end_at: string | null;
  auction_auto_state_id: string | null;
  auction_processed_at: string | null;
  current_state_id: string | null;
  current_lead_id: string | null;
  created_by: string;
  updated_by: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  full_name: string;
  primary_phone: string;
  type: LeadType;
  address: string | null;
  age: number | null;
  notes: string | null;
  current_state_id: string | null;
  created_by: string;
  last_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** public.leads_safe view — phone is masked unless the caller has access. */
export interface LeadSafe {
  id: string;
  full_name: string;
  primary_phone: string | null;
  phone_visible: boolean;
  type: LeadType;
  current_state_id: string | null;
  address: string | null;
  age: number | null;
  notes: string | null;
  created_by: string;
  last_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  creator_seq: number | null;
}

export interface LeadPhone {
  id: string;
  lead_id: string;
  phone: string;
  label: string | null;
  created_at: string;
}

/** Shape returned by the get_lead_phones(p_lead_id) RPC. */
export type LeadPhones = {
  primary: string;
  full_access: boolean;
  aux: { id: string; phone: string; label: string | null }[];
};

export interface LeadAdvisor {
  id: string;
  lead_id: string;
  advisor_id: string;
  access_type: "owner" | "shared" | "inactivity";
  shared_by: string | null;
  acquired_at: string;
  revoked_at: string | null;
  revoked_by: string | null;
}

export interface FollowUp {
  id: string;
  lead_id: string;
  advisor_id: string;
  type: FollowUpType;
  visibility: FollowUpVisibility;
  status: FollowUpStatus;
  summary: string;
  detail: string | null;
  happened_at: string;
  is_reminder: boolean;
  reminder_at: string | null;
  reminder_sent: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface VehicleFollowUp {
  id: string;
  vehicle_id: string;
  created_by: string;
  type: FollowUpType;
  visibility: FollowUpVisibility;
  status: FollowUpStatus;
  summary: string;
  detail: string | null;
  happened_at: string;
  is_reminder: boolean;
  reminder_at: string | null;
  reminder_sent: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Quote {
  id: string;
  vehicle_id: string | null;
  lead_id: string | null;
  created_by: string;
  auction: number;
  crane: number;
  transport: number;
  fob_or_msrp: number;
  blue_dollar: number;
  official_dollar: number;
  commission: number;
  documentation: number;
  fees_percent: number;
  transfer_percent: number;
  hybrid_export_cost: number;
  computed_fees: number | null;
  computed_transfer_usa: number | null;
  computed_cif: number | null;
  computed_tax_ga: number | null;
  computed_tax_iva: number | null;
  computed_tax_ice: number | null;
  computed_tax_total: number | null;
  computed_policy: number | null;
  computed_total_usd: number | null;
  computed_total_bob: number | null;
  computed_total_usd_blue: number | null;
  participation_guarantee: number;
  constants_snapshot: Record<string, unknown> | null;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  status: FollowUpStatus;
  visibility: EventVisibility;
  created_by: string;
  updated_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRecipient {
  id: string;
  event_id: string;
  advisor_id: string;
  created_at: string;
}

export interface StateRow {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  is_initial: boolean;
  is_final: boolean;
  allowed_roles: UserRole[];
  sort_order: number;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StateTransition {
  id: string;
  from_state_id: string;
  to_state_id: string;
  allowed_roles: UserRole[] | null;
  created_by: string;
  created_at: string;
}

export interface StateHistory {
  id: string;
  from_state_id: string | null;
  to_state_id: string;
  changed_by: string | null;
  note: string | null;
  changed_at: string;
}

export interface VehicleLead {
  id: string;
  vehicle_id: string;
  lead_id: string;
  is_active: boolean;
  linked_by: string;
  unlinked_by: string | null;
  linked_at: string;
  unlinked_at: string | null;
  notes: string | null;
}

export interface VehiclePayment {
  id: string;
  vehicle_id: string;
  lead_id: string;
  concept: string;
  amount_usd: number | null;
  amount_bob: number | null;
  payment_method: PaymentMethod;
  payment_date: string;
  reference: string | null;
  note: string | null;
  is_confirmed: boolean;
  confirmed_by: string | null;
  confirmed_at: string | null;
  created_by: string;
  updated_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleInterest {
  id: string;
  vehicle_id: string;
  lead_id: string;
  advisor_id: string;
  note: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  recipient_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  ref_table: string | null;
  ref_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type LogAction =
  | "lead_created" | "lead_updated" | "lead_deleted"
  | "lead_transferred" | "lead_shared" | "lead_unshared"
  | "lead_state_changed" | "lead_password_changed" | "lead_viewed_profile"
  | "follow_up_created" | "follow_up_updated" | "follow_up_deleted"
  | "vehicle_created" | "vehicle_updated" | "vehicle_deleted"
  | "vehicle_state_changed" | "vehicle_lead_linked" | "vehicle_lead_unlinked"
  | "vehicle_payment_created" | "vehicle_payment_updated" | "vehicle_payment_deleted"
  | "quote_created" | "quote_viewed"
  | "state_created" | "state_updated" | "state_deleted"
  | "transition_created" | "transition_deleted"
  | "event_created" | "event_updated" | "event_deleted"
  | "user_blocked" | "user_unblocked" | "user_role_changed" | "profile_updated"
  | "login" | "logout" | "quote_constants_updated";

export interface AuditLog {
  id: string;
  created_at: string;
  actor_id: string | null;
  action: LogAction;
  target_table: string | null;
  target_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

/** Shape returned by the get_analytics(from, to) RPC. */
export interface Analytics {
  period: { from: string; to: string };
  leads: { total: number; prospects: number; clients: number; new: number };
  leads_by_state: { state_id: string; state_name: string; color: string; count: number }[] | null;
  vehicles: { total: number; with_lead: number; new: number };
  vehicles_by_state: { state_id: string; state_name: string; color: string; count: number }[] | null;
  payments: { count: number; total_usd: number; total_bob: number; confirmed: number; pending: number };
  follow_ups: { total: number; period: number; pending_reminders: number };
  quotes: { total: number; period: number };
  advisors:
    | { id: string; name: string; leads_total: number; follow_ups_period: number; payments_period: number }[]
    | null;
}
