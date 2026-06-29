-- =====================================================================
-- Migration 2/2  —  CRM enhancements
-- Requires migration 20260629000001 (adds lead_type 'lead') to be applied first.
-- Safe to run in a single transaction (no ADD VALUE on existing enums here).
-- =====================================================================

set local search_path = public, extensions, pg_temp;

-- =====================================================================
-- 0. EXTENSIONS + IMMUTABLE unaccent wrapper (for accent-insensitive search)
-- =====================================================================
create extension if not exists "pg_trgm" with schema extensions;

-- unaccent() is STABLE, so it can't be used directly in an index expression.
-- This IMMUTABLE wrapper pins the dictionary and makes it indexable.
create or replace function public.f_unaccent("text")
returns "text"
language sql
immutable
parallel safe
strict
as $func$
  select public.unaccent('public.unaccent'::regdictionary, $1)
$func$;

alter function public.f_unaccent("text") owner to postgres;


-- =====================================================================
-- 1. ORIGIN: text+CHECK  ->  proper enum (adds referido, paracaidista)
-- =====================================================================
create type public.lead_origin as enum (
  'facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista'
);
alter type public.lead_origin owner to postgres;

-- leads_safe depends on leads.origin, so drop it before retyping the column.
drop view if exists public.leads_safe;

alter table public.leads drop constraint if exists "leads_origin_check";
alter table public.leads
  alter column origin type public.lead_origin
  using origin::public.lead_origin;

-- Recreate the safe view (identical shape, origin now enum).
create or replace view public.leads_safe with ("security_invoker"='true') as
 select "id",
    "full_name",
    public.get_lead_phone("id") as "primary_phone",
    (exists ( select 1
           from public.lead_advisors "la"
          where (("la"."lead_id" = "l"."id") and ("la"."advisor_id" = auth.uid()) and ("la"."revoked_at" is null)))) as "phone_visible",
    "type",
    "address",
    "age",
    "notes",
    "created_by",
    "last_follow_up_at",
    "created_at",
    "updated_at",
    "creator_seq",
    "city",
    "country",
    "gender",
    "origin"
   from public.leads "l"
  where ("deleted_at" is null);
alter view public.leads_safe owner to postgres;


-- =====================================================================
-- 2. LEAD TYPE: default prospect -> lead
-- =====================================================================
alter table public.leads alter column type set default 'lead'::public.lead_type;


-- =====================================================================
-- 3. create_lead(): new origin values + cast to enum + default type 'lead'
--    (signature unchanged -> grants preserved)
-- =====================================================================
create or replace function public.create_lead(
  "p_full_name" "text",
  "p_primary_phone" "text",
  "p_type" public.lead_type default 'lead'::public.lead_type,
  "p_address" "text" default null,
  "p_age" integer default null,
  "p_notes" "text" default null,
  "p_city" "text" default null,
  "p_country" "text" default 'Bolivia'::"text",
  "p_gender" "text" default null,
  "p_origin" "text" default null
) returns "jsonb"
    language "plpgsql" security definer
    as $$
declare
  v_caller   uuid := auth.uid();
  v_caller_p public.profiles;
  v_existing public.leads;
  v_new_lead public.leads;
begin
  if v_caller is null then raise exception 'No autenticado'; end if;
  select * into v_caller_p from public.profiles where id = v_caller;
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  if p_origin is not null and p_origin not in
     ('facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista') then
    raise exception 'Origen inválido: %', p_origin;
  end if;

  select * into v_existing from public.leads
   where primary_phone = p_primary_phone and deleted_at is null limit 1;
  if found then return public.notify_duplicate_lead_attempt(v_existing.id, v_caller); end if;

  begin
    insert into public.leads
      (full_name, primary_phone, type, address, age, notes, city, country, gender, origin, created_by)
    values
      (p_full_name, p_primary_phone, p_type, p_address, p_age, p_notes, p_city, p_country, p_gender,
       p_origin::public.lead_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true,
    'lead', to_jsonb(v_new_lead) - 'portal_password_hash' - 'portal_password_expires_at');
end; $$;


-- =====================================================================
-- 4. APP SETTINGS: exchange mode + unified rate + participation guarantee %
-- =====================================================================
alter table public.app_settings
  add column if not exists "quote_exchange_mode" "text" not null default 'both',
  add column if not exists "quote_unified_dollar" numeric(10,4) not null default 6.97,
  add column if not exists "quote_participation_guarantee_percent" numeric(8,6) not null default 0.15;

alter table public.app_settings drop constraint if exists "app_settings_exchange_mode_chk";
alter table public.app_settings
  add constraint "app_settings_exchange_mode_chk"
  check ("quote_exchange_mode" in ('official','blue','unified','both'));

comment on column public.app_settings."quote_exchange_mode" is
  'Modo de tipo de cambio de referencia para el frontend: official | blue | unified | both.';
comment on column public.app_settings."quote_unified_dollar" is
  'Tipo de cambio único (unificado) usado cuando el modo es unified/both.';
comment on column public.app_settings."quote_participation_guarantee_percent" is
  'Porcentaje por defecto de garantía de participación (USA). Base = auction. Default 0.15.';


-- =====================================================================
-- 5. update_quote_constants(): handle the 3 new keys (signature unchanged)
-- =====================================================================
create or replace function public.update_quote_constants("p_constants" "jsonb") returns "void"
    language "plpgsql" security definer
    as $$
declare v_role user_role := public.get_my_role();
begin
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  if p_constants ? 'quote_exchange_mode'
     and (p_constants->>'quote_exchange_mode') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido: %', p_constants->>'quote_exchange_mode';
  end if;

  update public.app_settings set
    quote_commission                 = coalesce((p_constants->>'quote_commission')::numeric,                 quote_commission),
    quote_documentation              = coalesce((p_constants->>'quote_documentation')::numeric,              quote_documentation),
    quote_hybrid_export_cost         = coalesce((p_constants->>'quote_hybrid_export_cost')::numeric,         quote_hybrid_export_cost),
    quote_official_dollar            = coalesce((p_constants->>'quote_official_dollar')::numeric,            quote_official_dollar),
    quote_blue_dollar                = coalesce((p_constants->>'quote_blue_dollar')::numeric,                quote_blue_dollar),
    quote_unified_dollar             = coalesce((p_constants->>'quote_unified_dollar')::numeric,             quote_unified_dollar),
    quote_exchange_mode              = coalesce(p_constants->>'quote_exchange_mode',                         quote_exchange_mode),
    quote_participation_guarantee_percent = coalesce((p_constants->>'quote_participation_guarantee_percent')::numeric, quote_participation_guarantee_percent),
    quote_fees_percent               = coalesce((p_constants->>'quote_fees_percent')::numeric,               quote_fees_percent),
    quote_transfer_percent           = coalesce((p_constants->>'quote_transfer_percent')::numeric,           quote_transfer_percent),
    quote_gasoline_dp_factor         = coalesce((p_constants->>'quote_gasoline_dp_factor')::numeric,         quote_gasoline_dp_factor),
    quote_sure_percent               = coalesce((p_constants->>'quote_sure_percent')::numeric,               quote_sure_percent),
    quote_flete                      = coalesce((p_constants->>'quote_flete')::numeric,                      quote_flete),
    quote_gto_pto                    = coalesce((p_constants->>'quote_gto_pto')::numeric,                    quote_gto_pto),
    quote_gto_garage                 = coalesce((p_constants->>'quote_gto_garage')::numeric,                 quote_gto_garage),
    quote_utility                    = coalesce((p_constants->>'quote_utility')::numeric,                    quote_utility),
    quote_ga_percent                 = coalesce((p_constants->>'quote_ga_percent')::numeric,                 quote_ga_percent),
    quote_iva_percent                = coalesce((p_constants->>'quote_iva_percent')::numeric,                quote_iva_percent),
    quote_ice_percent                = coalesce((p_constants->>'quote_ice_percent')::numeric,                quote_ice_percent),
    quote_policy_garage_invoice      = coalesce((p_constants->>'quote_policy_garage_invoice')::numeric,      quote_policy_garage_invoice),
    quote_policy_agencia             = coalesce((p_constants->>'quote_policy_agencia')::numeric,             quote_policy_agencia),
    quote_policy_gas_and_sao         = coalesce((p_constants->>'quote_policy_gas_and_sao')::numeric,         quote_policy_gas_and_sao),
    quote_policy_sales_invoice       = coalesce((p_constants->>'quote_policy_sales_invoice')::numeric,       quote_policy_sales_invoice),
    quote_policy_storage             = coalesce((p_constants->>'quote_policy_storage')::numeric,             quote_policy_storage),
    quote_china_export_docs          = coalesce((p_constants->>'quote_china_export_docs')::numeric,          quote_china_export_docs),
    quote_china_crane                = coalesce((p_constants->>'quote_china_crane')::numeric,                quote_china_crane),
    quote_china_logistics_commission = coalesce((p_constants->>'quote_china_logistics_commission')::numeric, quote_china_logistics_commission),
    quote_china_entry_docs           = coalesce((p_constants->>'quote_china_entry_docs')::numeric,           quote_china_entry_docs),
    quote_china_ga_percent           = coalesce((p_constants->>'quote_china_ga_percent')::numeric,           quote_china_ga_percent),
    quote_china_iva_percent          = coalesce((p_constants->>'quote_china_iva_percent')::numeric,          quote_china_iva_percent),
    quote_china_ice_percent          = coalesce((p_constants->>'quote_china_ice_percent')::numeric,          quote_china_ice_percent),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;


-- =====================================================================
-- 6. QUOTES: new columns + unified total + participation %, drop 'hidden'
-- =====================================================================
alter table public.quotes
  add column if not exists "unified_dollar"            numeric(10,4) not null default 0,
  add column if not exists "computed_total_unified"    numeric(14,2),
  add column if not exists "participation_guarantee_percent" numeric(8,6) not null default 0.15,
  add column if not exists "favorites_count"           integer not null default 0,
  add column if not exists "reports_count"             integer not null default 0;

comment on column public.quotes."unified_dollar" is 'Tipo de cambio unificado snapshot al crear la cotización.';
comment on column public.quotes."computed_total_unified" is 'Total estimado en bolivianos usando el TC unificado.';
comment on column public.quotes."participation_guarantee_percent" is 'Porcentaje de garantía de participación (base = auction).';
comment on column public.quotes."favorites_count" is 'Cantidad de usuarios internos que marcaron esta cotización como favorita.';
comment on column public.quotes."reports_count" is 'Cantidad de reportes únicos. Al llegar a 3 la cotización pasa a invalid.';

-- Remove the 'hidden' status: migrate existing rows, then tighten the CHECK.
update public.quotes set status = 'active' where status = 'hidden';
alter table public.quotes drop constraint if exists "quotes_status_check";
alter table public.quotes
  add constraint "quotes_status_check"
  check (status in ('active','reported','invalid'));

comment on column public.quotes."status" is 'active | reported (1-2 reportes) | invalid (>=3 reportes o forzado)';

-- set_quote_status(): drop 'hidden' from allowed values
create or replace function public.set_quote_status("p_quote_id" "uuid", "p_status" "text") returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
  select role into v_role from profiles where id = v_uid;
  if v_role not in ('owner', 'admin') then
    raise exception 'sin permiso para cambiar estado de cotización';
  end if;
  if p_status not in ('active', 'invalid') then
    raise exception 'estado inválido: %', p_status;
  end if;
  update quotes set status = p_status, updated_at = now() where id = p_quote_id;
  if not found then raise exception 'cotización no encontrada'; end if;
end;
$$;


-- =====================================================================
-- 7. QUOTE FAVORITES (personal, with public counter on quotes)
-- =====================================================================
create table if not exists public.quote_favorites (
  "id"         "uuid" default extensions.uuid_generate_v4() not null primary key,
  "quote_id"   "uuid" not null references public.quotes(id) on delete cascade,
  "user_id"    "uuid" not null references public.profiles(id) on delete cascade,
  "created_at" timestamp with time zone default now() not null,
  unique ("quote_id","user_id")
);
alter table public.quote_favorites owner to postgres;
comment on table public.quote_favorites is 'Favoritos de cotizaciones por usuario interno. El conteo vive en quotes.favorites_count.';

create index if not exists "idx_qfav_user"  on public.quote_favorites using btree ("user_id");
create index if not exists "idx_qfav_quote" on public.quote_favorites using btree ("quote_id");

create or replace function public.tg_quote_favorites_count() returns "trigger"
    language "plpgsql" security definer
    as $$
begin
  if tg_op = 'INSERT' then
    update public.quotes set favorites_count = favorites_count + 1 where id = new.quote_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.quotes set favorites_count = greatest(0, favorites_count - 1) where id = old.quote_id;
    return old;
  end if;
  return null;
end; $$;
alter function public.tg_quote_favorites_count() owner to postgres;

create trigger "trg_qfav_count" after insert or delete on public.quote_favorites
  for each row execute function public.tg_quote_favorites_count();

create or replace function public.toggle_quote_favorite("p_quote_id" "uuid") returns "jsonb"
    language "plpgsql" security definer
    as $$
declare v_uid uuid := auth.uid(); v_exists boolean; v_count int;
begin
  if v_uid is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.quotes where id = p_quote_id) then
    raise exception 'Cotización no encontrada';
  end if;

  select exists(select 1 from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid)
    into v_exists;

  if v_exists then
    delete from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid;
  else
    insert into public.quote_favorites (quote_id, user_id) values (p_quote_id, v_uid)
    on conflict (quote_id, user_id) do nothing;
  end if;

  select favorites_count into v_count from public.quotes where id = p_quote_id;
  return jsonb_build_object('favorited', not v_exists, 'count', coalesce(v_count, 0));
end; $$;
alter function public.toggle_quote_favorite("p_quote_id" "uuid") owner to postgres;

alter table public.quote_favorites enable row level security;

create policy "quote_favorites: leer propias" on public.quote_favorites
  for select to "authenticated" using ("user_id" = auth.uid());
create policy "quote_favorites: insertar propias" on public.quote_favorites
  for insert to "authenticated" with check ("user_id" = auth.uid());
create policy "quote_favorites: eliminar propias" on public.quote_favorites
  for delete to "authenticated" using ("user_id" = auth.uid());


-- =====================================================================
-- 8. QUOTE REPORTS (unique per user; 3rd report -> invalid)
-- =====================================================================
create table if not exists public.quote_reports (
  "id"          "uuid" default extensions.uuid_generate_v4() not null primary key,
  "quote_id"    "uuid" not null references public.quotes(id) on delete cascade,
  "reporter_id" "uuid" not null references public.profiles(id) on delete cascade,
  "reason"      "text",
  "created_at"  timestamp with time zone default now() not null,
  unique ("quote_id","reporter_id")
);
alter table public.quote_reports owner to postgres;
comment on table public.quote_reports is 'Reportes únicos por usuario. 3 reportes => quotes.status = invalid (vía trigger).';

create index if not exists "idx_qrep_quote" on public.quote_reports using btree ("quote_id");

create or replace function public.tg_quote_reports_apply() returns "trigger"
    language "plpgsql" security definer
    as $$
declare v_qid uuid; v_count int;
begin
  v_qid := coalesce(new.quote_id, old.quote_id);
  select count(*) into v_count from public.quote_reports where quote_id = v_qid;

  if v_count >= 3 then
    update public.quotes set reports_count = v_count, status = 'invalid' where id = v_qid;
  else
    update public.quotes
       set reports_count = v_count,
           status = case when status = 'active' and v_count > 0 then 'reported' else status end
     where id = v_qid;
  end if;

  if tg_op = 'INSERT' then
    -- keep legacy single-report columns pointing at the latest report (for display)
    update public.quotes
       set reported_by = new.reporter_id, reported_at = now(), report_reason = new.reason
     where id = v_qid;
    return new;
  end if;
  return old;
end; $$;
alter function public.tg_quote_reports_apply() owner to postgres;

create trigger "trg_qrep_apply" after insert or delete on public.quote_reports
  for each row execute function public.tg_quote_reports_apply();

-- report_quote(): now writes to quote_reports (signature unchanged -> grants preserved)
create or replace function public.report_quote("p_quote_id" "uuid", "p_reason" "text" default null) returns "void"
    language "plpgsql" security definer
    as $$
declare v_quote public.quotes; v_admin record;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_quote from public.quotes where id = p_quote_id;
  if not found then raise exception 'Cotización no encontrada'; end if;

  begin
    insert into public.quote_reports (quote_id, reporter_id, reason)
    values (p_quote_id, auth.uid(), p_reason);
  exception when unique_violation then
    raise exception 'Ya reportaste esta cotización';
  end;

  for v_admin in
    select id from public.profiles where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_admin.id, 'general', 'Cotización reportada',
            coalesce('Motivo: ' || p_reason, 'Una cotización fue reportada.'), 'quotes', p_quote_id);
  end loop;

  if v_quote.created_by is distinct from auth.uid()
     and not exists (select 1 from public.profiles
                     where id = v_quote.created_by and role in ('admin','owner')) then
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_quote.created_by, 'general', 'Tu cotización fue reportada',
            coalesce('Motivo: ' || p_reason, 'Tu cotización fue reportada y será revisada.'),
            'quotes', p_quote_id);
  end if;
end; $$;

alter table public.quote_reports enable row level security;

create policy "quote_reports: leer" on public.quote_reports
  for select to "authenticated"
  using ((public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]))
         or ("reporter_id" = auth.uid()));
create policy "quote_reports: insertar propio" on public.quote_reports
  for insert to "authenticated"
  with check (("reporter_id" = auth.uid())
              and not coalesce((select is_blocked from public.profiles where id = auth.uid()), false));
create policy "quote_reports: eliminar admin/owner" on public.quote_reports
  for delete to "authenticated"
  using (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]));


-- =====================================================================
-- 9. QUOTE COMMENTS (infinite nesting, YouTube-style, soft delete)
-- =====================================================================
create table if not exists public.quote_comments (
  "id"         "uuid" default extensions.uuid_generate_v4() not null primary key,
  "quote_id"   "uuid" not null references public.quotes(id) on delete cascade,
  "parent_id"  "uuid" references public.quote_comments(id) on delete cascade,
  "author_id"  "uuid" not null references public.profiles(id) on delete cascade,
  "body"       "text" not null,
  "is_deleted" boolean not null default false,
  "deleted_by" "uuid" references public.profiles(id),
  "deleted_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "quote_comments_body_not_empty" check ("is_deleted" or btrim("body") <> '')
);
alter table public.quote_comments owner to postgres;
comment on table public.quote_comments is 'Comentarios de cotizaciones con anidamiento infinito (parent_id). Soft delete conserva el hilo.';

create index if not exists "idx_qcom_quote"  on public.quote_comments using btree ("quote_id");
create index if not exists "idx_qcom_parent" on public.quote_comments using btree ("parent_id");

create trigger "trg_qcom_upd" before update on public.quote_comments
  for each row execute function public.set_updated_at();

-- Soft delete (author, admin, owner). Keeps children visible as a thread.
create or replace function public.delete_quote_comment("p_comment_id" "uuid") returns "void"
    language "plpgsql" security definer
    as $$
declare v_c public.quote_comments; v_role user_role := public.get_my_role();
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_c from public.quote_comments where id = p_comment_id;
  if not found then raise exception 'Comentario no encontrado'; end if;
  if v_c.author_id <> auth.uid() and v_role not in ('admin','owner') then
    raise exception 'Sin permiso para eliminar este comentario';
  end if;

  update public.quote_comments
     set is_deleted = true, deleted_by = auth.uid(), deleted_at = now(), body = ''
   where id = p_comment_id;
end; $$;
alter function public.delete_quote_comment("p_comment_id" "uuid") owner to postgres;

alter table public.quote_comments enable row level security;

create policy "quote_comments: leer" on public.quote_comments
  for select to "authenticated" using (true);

create policy "quote_comments: insertar" on public.quote_comments
  for insert to "authenticated"
  with check (("author_id" = auth.uid())
              and exists (select 1 from public.profiles p
                          where p.id = auth.uid()
                            and p.role = any (array['advisor'::public.user_role,'admin'::public.user_role,'owner'::public.user_role])
                            and coalesce(p.is_blocked,false) = false));

-- Edit (and hard-delete fallback) by author / admin / owner.
create policy "quote_comments: editar" on public.quote_comments
  for update to "authenticated"
  using (("author_id" = auth.uid())
         or (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role])))
  with check (("author_id" = auth.uid())
              or (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role])));

create policy "quote_comments: eliminar" on public.quote_comments
  for delete to "authenticated"
  using (("author_id" = auth.uid())
         or (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role])));

-- Live comments via realtime (guarded; ignore if already a member).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quote_comments'
  ) then
    alter publication supabase_realtime add table public.quote_comments;
  end if;
end $$;


-- =====================================================================
-- 10. CATALOG: year, fuel type, custom fields, multi-image table + bucket
-- =====================================================================
create type public.catalog_fuel_type as enum (
  'gasoline','hybrid','plugin_hybrid','diesel','electric','other'
);
alter type public.catalog_fuel_type owner to postgres;

alter table public.catalog_vehicles
  add column if not exists "year"          integer,
  add column if not exists "fuel_type"     public.catalog_fuel_type,
  add column if not exists "custom_fields" "jsonb" not null default '{}'::jsonb;

alter table public.catalog_vehicles drop constraint if exists "catalog_vehicles_year_chk";
alter table public.catalog_vehicles
  add constraint "catalog_vehicles_year_chk"
  check ("year" is null or ("year" between 1900 and 2100));

comment on column public.catalog_vehicles."year"          is 'Año del modelo (opcional).';
comment on column public.catalog_vehicles."fuel_type"     is 'gasoline | hybrid | plugin_hybrid | diesel | electric | other.';
comment on column public.catalog_vehicles."custom_fields" is 'Campos personalizados libres { etiqueta: valor }.';

-- Multi-image table
create table if not exists public.catalog_vehicle_images (
  "id"                 "uuid" default extensions.uuid_generate_v4() not null primary key,
  "catalog_vehicle_id" "uuid" not null references public.catalog_vehicles(id) on delete cascade,
  "url"                "text" not null,
  "sort_order"         integer not null default 0,
  "created_at"         timestamp with time zone default now() not null
);
alter table public.catalog_vehicle_images owner to postgres;
comment on table public.catalog_vehicle_images is 'Imágenes (múltiples, ordenadas) de cada vehículo del catálogo China.';

create index if not exists "idx_cvi_vehicle" on public.catalog_vehicle_images using btree ("catalog_vehicle_id","sort_order");

-- Migrate existing image_url / _2 / _3 into the new table, preserving order
insert into public.catalog_vehicle_images (catalog_vehicle_id, url, sort_order)
select id, image_url,   0 from public.catalog_vehicles where image_url   is not null and btrim(image_url)   <> ''
union all
select id, image_url_2, 1 from public.catalog_vehicles where image_url_2 is not null and btrim(image_url_2) <> ''
union all
select id, image_url_3, 2 from public.catalog_vehicles where image_url_3 is not null and btrim(image_url_3) <> '';

alter table public.catalog_vehicles
  drop column if exists "image_url",
  drop column if exists "image_url_2",
  drop column if exists "image_url_3";

alter table public.catalog_vehicle_images enable row level security;

create policy "catalog_vehicle_images: leer autenticado" on public.catalog_vehicle_images
  for select to "authenticated" using (true);
create policy "catalog_vehicle_images: admin/owner gestionar" on public.catalog_vehicle_images
  to "authenticated"
  using (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]))
  with check (public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]));

-- Storage bucket for catalog images (public read, admin/owner write)
insert into storage.buckets (id, name, public)
values ('catalog','catalog', true)
on conflict (id) do nothing;

create policy "catalog_read_public" on storage.objects
  as permissive for select to public
  using (bucket_id = 'catalog');
create policy "catalog_insert_admin" on storage.objects
  as permissive for insert to authenticated
  with check (bucket_id = 'catalog'
              and public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]));
create policy "catalog_update_admin" on storage.objects
  as permissive for update to authenticated
  using (bucket_id = 'catalog'
         and public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]));
create policy "catalog_delete_admin" on storage.objects
  as permissive for delete to authenticated
  using (bucket_id = 'catalog'
         and public.get_my_role() = any (array['admin'::public.user_role,'owner'::public.user_role]));


-- =====================================================================
-- 11. LEAD SEARCH (accent-insensitive, RLS-respecting RPC)
-- =====================================================================
create index if not exists "idx_leads_name_trgm" on public.leads
  using gin (public.f_unaccent(lower("full_name")) extensions.gin_trgm_ops)
  where ("deleted_at" is null);

create index if not exists "idx_leads_city_trgm" on public.leads
  using gin (public.f_unaccent(lower(coalesce("city",''))) extensions.gin_trgm_ops)
  where ("deleted_at" is null);

-- SECURITY INVOKER: reads through leads_safe, so RLS + phone masking apply.
create or replace function public.search_leads("p_q" "text", "p_limit" integer default 20)
returns setof public.leads_safe
    language "sql" stable
    as $$
  select *
  from public.leads_safe
  where p_q is not null and btrim(p_q) <> ''
    and (
      public.f_unaccent(lower("full_name"))            like '%' || public.f_unaccent(lower(p_q)) || '%'
      or public.f_unaccent(lower(coalesce("city",''))) like '%' || public.f_unaccent(lower(p_q)) || '%'
    )
  order by "full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;
alter function public.search_leads("p_q" "text", "p_limit" integer) owner to postgres;


-- =====================================================================
-- 12. VEHICLES: drop price; estimated total now comes from quotes
-- =====================================================================
drop function if exists public.update_vehicle_price("uuid", numeric);
alter table public.vehicles drop column if exists "price";

-- Convenience: latest ACTIVE quote totals for a vehicle (all exchange modes).
-- SECURITY DEFINER so public vehicle pages can show an estimate (quotes RLS is auth-only).
create or replace function public.get_vehicle_estimate("p_vehicle_id" "uuid") returns "jsonb"
    language "sql" stable security definer
    as $$
  select jsonb_build_object(
    'quote_id',       q.id,
    'kind',           q.kind,
    'total_usd',      q.computed_total_usd,
    'total_usd_blue', q.computed_total_usd_blue,
    'total_bob',      q.computed_total_bob,
    'total_unified',  q.computed_total_unified,
    'created_at',     q.created_at
  )
  from public.quotes q
  where q.vehicle_id = p_vehicle_id and q.status = 'active'
  order by q.created_at desc
  limit 1;
$$;
alter function public.get_vehicle_estimate("p_vehicle_id" "uuid") owner to postgres;


-- =====================================================================
-- 13. GRANTS (mirror existing project conventions; RLS / SECURITY DEFINER gate access)
-- =====================================================================
grant all on table public.quote_favorites       to "anon","authenticated","service_role";
grant all on table public.quote_reports          to "anon","authenticated","service_role";
grant all on table public.quote_comments         to "anon","authenticated","service_role";
grant all on table public.catalog_vehicle_images to "anon","authenticated","service_role";

grant all on function public.f_unaccent("text")                              to "anon","authenticated","service_role";
grant all on function public.toggle_quote_favorite("uuid")                   to "anon","authenticated","service_role";
grant all on function public.delete_quote_comment("uuid")                    to "anon","authenticated","service_role";
grant all on function public.get_vehicle_estimate("uuid")                    to "anon","authenticated","service_role";
grant all on function public.tg_quote_favorites_count()                      to "anon","authenticated","service_role";
grant all on function public.tg_quote_reports_apply()                        to "anon","authenticated","service_role";

grant all on function public.search_leads("text", integer)                   to "authenticated","service_role";
