-- supabase/migrations/XXXX_vehicles_copart_fields.sql
alter table public.vehicles
  add column if not exists primary_damage          text,
  add column if not exists secondary_damage        text,
  add column if not exists estimated_retail_value  numeric(14,2),
  add column if not exists cylinders               text,        -- text: cy puede ser "4", "ROTARY", "ELECTRIC"
  add column if not exists has_key                 boolean,
  add column if not exists vehicle_type            text,
  add column if not exists body_style              text,
  add column if not exists buy_now_price           numeric(14,2);