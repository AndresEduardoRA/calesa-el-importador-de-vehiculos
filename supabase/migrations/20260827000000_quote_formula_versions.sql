-- =============================================================================
-- 20260827000000 — Fórmula de cotización versionada (solo modelo de datos)
-- -----------------------------------------------------------------------------
-- Implementa el modelo de docs/formulas-versionadas.md. A propósito NO cambia
-- el comportamiento de la app: ningún motor de cálculo lee todavía esta tabla
-- (default*Inputs sigue leyendo app_settings tal cual), así que cotizar da
-- exactamente los mismos números que antes de esta migración. Eso llega en un
-- trabajo aparte que cambia src/.
--
-- Qué trae:
--   1. public.quote_formula_versions — una fila por versión, jsonb `params`
--      validado contra un allowlist por origen (§3 del documento).
--   2. validate_quote_formula_params(text, jsonb) — el candado real: PostgREST
--      expone las RPC de escritura al navegador, así que la validación de
--      TypeScript (quote-formula.ts) no alcanza sola.
--   3. Tres RPC de escritura — guardar borrador, publicar (optimista) y
--      revertir (copia append-only, nunca reactivación) — con el mismo patrón
--      de gate que update_quote_constants: SECURITY DEFINER, assert_authenticated
--      + assert_not_blocked, chequeo de rol adentro, rastro en audit_logs.
--   4. quotes.formula_version_id con FK COMPUESTA (id, import_source) — impide
--      que una cotización China apunte a una fórmula USA.
--   5. Semilla de las 3 versiones v1 publicadas, LEYENDO app_settings (sin
--      hardcodear números). update_quote_constants y app_settings NO se tocan.
--
-- Por qué created_by/published_by NO llevan `references public.profiles(id)`
-- ------------------------------------------------------------------------
-- El boceto de §3.1 del documento sí las tiene, pero es un boceto "no
-- ejecutable" a propósito. supabase/seed/01_base.sql hace
-- `TRUNCATE ... public.profiles ... CASCADE`, y TRUNCATE CASCADE arrastra a
-- CUALQUIER tabla con FK hacia profiles sin mirar el ON DELETE — es la misma
-- razón, palabra por palabra, por la que 20260824040743_rbac_catalog_seed.sql
-- dejó permissions/roles/role_permissions sin FK hacia profiles (ver el
-- comentario de esa migración). Con la FK puesta, cada `supabase db reset`
-- borraría las versiones publicadas que esta misma migración siembra más
-- abajo. Sin la FK, la tabla sobrevive al TRUNCATE — igual que el catálogo
-- RBAC — porque no está en la lista de tablas que trunca 01_base.sql ni
-- referencia a una que sí lo esté.
--
-- Por qué la semilla del paso 5 también vive en supabase/seed/01_base.sql
-- ------------------------------------------------------------------------
-- `supabase db reset` corre las MIGRACIONES antes que el SEED. En ese momento
-- `app_settings` todavía no tiene la fila id=1 (la inserta el propio seed,
-- paso 1 de 01_base.sql — remote_schema.sql es un dump schema-only, 0 INSERT).
-- El `INSERT ... SELECT ... FROM app_settings` de acá abajo, corriendo ANTES
-- de esa fila, no encuentra nada y no inserta nada — eso es intencional y
-- seguro (WHERE NOT EXISTS + FROM la fila real), no un bug. En producción es
-- al revés: nunca corre un seed, así que esta migración encuentra la fila real
-- de producción y siembra ahí mismo, con SUS valores. Para que `db reset`
-- también quede con las 3 versiones v1 en local, 01_base.sql repite el MISMO
-- INSERT ... SELECT inmediatamente después de insertar la fila de
-- app_settings — comentado allá como "espejo de esta migración", mismo criterio
-- que ya usa 02_catalogos.sql con quote_depreciation_factors.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLA
-- -----------------------------------------------------------------------------
create table public.quote_formula_versions (
  id                 uuid primary key default extensions.uuid_generate_v4(),

  -- Mismo vocabulario que quotes.import_source (text + CHECK, no enum: ver el
  -- comentario de esa columna en quotes).
  import_source      text not null,

  -- NULL mientras es borrador; se asigna AL PUBLICAR (nunca al crear).
  version            integer,

  status             text not null default 'draft',

  -- Parámetros de la fórmula. Allowlist por origen validada por
  -- validate_quote_formula_params() más abajo — nunca se escribe directo.
  params             jsonb not null,

  -- Reservado y vacío en v1 (ver docs/formulas-versionadas.md §2). Ningún
  -- motor lo lee todavía.
  flags              jsonb not null default '{}'::jsonb,

  label              text,
  -- POR QUÉ se cambió. Obligatorio al publicar (qfv_note_required_chk).
  note               text,

  -- De qué versión salió ésta: la copia al revertir, o la versión publicada
  -- vigente al momento de abrir un borrador. Sin FK a profiles — ver arriba.
  source_version_id  uuid references public.quote_formula_versions(id),
  created_by         uuid,
  created_at         timestamptz not null default now(),
  published_by       uuid,
  published_at       timestamptz,
  superseded_at      timestamptz,

  constraint qfv_import_source_chk
    check (import_source in ('usa','china','office')),
  constraint qfv_status_chk
    check (status in ('draft','published','archived')),
  -- Una publicada (o archivada) tiene número y fecha; un borrador no tiene
  -- ninguno de los dos.
  constraint qfv_published_shape_chk check (
    (status = 'draft'  and version is null and published_at is null)
    or
    (status <> 'draft' and version is not null and published_at is not null)
  ),
  -- Publicar exige explicar por qué (§8, riesgo 1 del documento).
  constraint qfv_note_required_chk
    check (status = 'draft' or (note is not null and length(btrim(note)) > 0)),

  -- Habilita la FK compuesta desde quotes (§4.1): referenciar (id,
  -- import_source) impide que una cotización de un origen apunte a la
  -- versión de otro.
  constraint qfv_id_source_uq unique (id, import_source)
);

comment on table public.quote_formula_versions is
  'Versiones de la fórmula de cotización, una serie por import_source (usa | china | office). Append-only: "volver atrás" publica una copia, nunca reactiva una fila vieja. Ver docs/formulas-versionadas.md.';
comment on column public.quote_formula_versions.params is
  'Parámetros de la fórmula para este origen, validados contra un allowlist por origen (validate_quote_formula_params). Oficina no tiene ninguno: siempre {}.';
comment on column public.quote_formula_versions.flags is
  'Reservado para la primera bandera de comportamiento real (no de parámetro). Vacío en v1 — ver docs/formulas-versionadas.md §2.';
comment on column public.quote_formula_versions.version is
  'Número por origen, asignado AL PUBLICAR (nunca al crear el borrador). Nunca se reusa: qfv_source_version_uq.';
comment on column public.quote_formula_versions.source_version_id is
  'De qué versión salió ésta: el borrador la copia de la publicada vigente al abrirse, y un revert la copia de la versión a la que vuelve.';
comment on column public.quote_formula_versions.created_by is
  'uuid de auth.users, SIN foreign key a profiles a propósito (ver cabecera de esta migración): así la fila sobrevive al TRUNCATE ... profiles CASCADE de supabase/seed/01_base.sql.';
comment on column public.quote_formula_versions.published_by is
  'Igual que created_by: sin FK a profiles a propósito.';

-- Numeración monotónica por origen; los números nunca se reusan.
create unique index qfv_source_version_uq
  on public.quote_formula_versions (import_source, version)
  where version is not null;

-- Exactamente una publicada por origen.
create unique index qfv_one_published_uq
  on public.quote_formula_versions (import_source)
  where status = 'published';

-- A lo sumo un borrador por origen (§8, riesgo 6: el otro medio de la
-- mitigación es el publish optimista de quote_formula_publish).
create unique index qfv_one_draft_uq
  on public.quote_formula_versions (import_source)
  where status = 'draft';

create index idx_qfv_import_source on public.quote_formula_versions (import_source);

-- -----------------------------------------------------------------------------
-- 2. RLS — SELECT para todo autenticado, CERO política de escritura
-- -----------------------------------------------------------------------------
-- La ausencia de política de INSERT/UPDATE/DELETE ES el enforcement (mismo
-- patrón que permissions/roles/role_permissions): no hace falta una regla que
-- diga "nadie escribe directo", alcanza con que la política no exista. Las
-- tres RPC de más abajo son SECURITY DEFINER y son el único camino de
-- escritura.
alter table public.quote_formula_versions enable row level security;

create policy "quote_formula_versions: leer"
  on public.quote_formula_versions for select
  to authenticated
  using (true);

grant all on table public.quote_formula_versions to service_role;
grant select on table public.quote_formula_versions to authenticated;

-- -----------------------------------------------------------------------------
-- 3. validate_quote_formula_params — el candado real
-- -----------------------------------------------------------------------------
-- Mismo reparto de claves que docs/formulas-versionadas.md §9 y que
-- src/features/configuracion/lib/quote-formula.ts (USA_FORMULA_KEYS /
-- CHINA_FORMULA_KEYS / OFFICE_FORMULA_KEYS). Si el reparto de acá y el de TS
-- alguna vez divergen, éste manda: PostgREST expone las tres RPC de escritura
-- directo al navegador, así que la validación de TypeScript es UX, no el
-- candado.
create function public.validate_quote_formula_params(p_source text, p_params jsonb)
returns text
language plpgsql
as $$
declare
  v_allowed text[];
  v_key text;
begin
  if p_source not in ('usa','china','office') then
    return format('Origen desconocido: %s', p_source);
  end if;

  if jsonb_typeof(p_params) is distinct from 'object' then
    return 'params debe ser un objeto jsonb';
  end if;

  v_allowed := case p_source
    when 'usa' then array[
      'quote_commission','quote_documentation','quote_fees_percent',
      'quote_hybrid_export_cost','quote_special_usa_account','quote_ga_percent',
      'quote_iva_percent','quote_ice_percent','quote_participation_guarantee_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    when 'china' then array[
      'quote_china_export_docs','quote_china_crane','quote_china_logistics_commission',
      'quote_china_entry_docs','quote_china_ga_percent','quote_china_iva_percent',
      'quote_china_ice_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    -- Oficina: array vacío a propósito. No tiene ningún parámetro versionable
    -- (una venta en plaza no importa nada) — cualquier clave la rechaza.
    else array[]::text[]
  end;

  for v_key in select jsonb_object_keys(p_params) loop
    if not (v_key = any(v_allowed)) then
      return format('La clave "%s" no pertenece a la fórmula de %s (o es tipo de cambio / presentación, que no se versiona)', v_key, p_source);
    end if;
    if jsonb_typeof(p_params -> v_key) <> 'number' then
      return format('Valor no numérico para "%s"', v_key);
    end if;
  end loop;

  return null;
end;
$$;

comment on function public.validate_quote_formula_params(text, jsonb) is
  'Devuelve el mensaje de error, o NULL si params es válido para ese origen. Interno: sin GRANT a authenticated, así que PostgREST no lo expone como RPC (se llama desde dentro de las tres funciones SECURITY DEFINER de abajo, que corren con los privilegios del owner).';

revoke all on function public.validate_quote_formula_params(text, jsonb) from public;
grant all on function public.validate_quote_formula_params(text, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 4. RPC de escritura — mismo patrón de gate que update_quote_constants
-- -----------------------------------------------------------------------------

-- 4.1 Guardar borrador — crea el borrador del origen, o sobreescribe el que ya
-- existe (a lo sumo uno por origen: qfv_one_draft_uq). Un segundo admin que
-- llama esto mientras otro ya tiene un borrador abierto edita EL MISMO
-- borrador, no crea uno nuevo — el índice parcial ya lo impediría con un error
-- de constraint si se intentara insertar dos veces. La protección contra
-- pisarse de verdad es el publish optimista de abajo, no acá.
create function public.quote_formula_save_draft(
  p_source text,
  p_params jsonb,
  p_label  text default null,
  p_note   text default null,
  p_flags  jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role user_role := public.get_my_role();
  v_err  text;
  v_id   uuid;
  v_published_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  if p_source not in ('usa','china','office') then
    raise exception 'Origen desconocido: %', p_source;
  end if;

  v_err := public.validate_quote_formula_params(p_source, p_params);
  if v_err is not null then
    raise exception '%', v_err;
  end if;

  select id into v_id
  from public.quote_formula_versions
  where import_source = p_source and status = 'draft';

  if v_id is not null then
    update public.quote_formula_versions
    set params = p_params,
        flags  = coalesce(p_flags, '{}'::jsonb),
        label  = p_label,
        note   = p_note
    where id = v_id;
  else
    select id into v_published_id
    from public.quote_formula_versions
    where import_source = p_source and status = 'published';

    insert into public.quote_formula_versions
      (import_source, status, params, flags, label, note, source_version_id, created_by)
    values
      (p_source, 'draft', p_params, coalesce(p_flags, '{}'::jsonb), p_label, p_note, v_published_id, auth.uid())
    returning id into v_id;
  end if;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_id,
    jsonb_build_object('op', 'save_draft', 'import_source', p_source, 'params', p_params)
  );

  return v_id;
end;
$$;

comment on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb) is
  'Crea o sobreescribe el borrador (a lo sumo uno por origen) de quote_formula_versions. admin/owner, igual que update_quote_constants.';

revoke all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb) from public;
grant all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb) to authenticated;
grant all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb) to service_role;

-- 4.2 Publicar — OPTIMISTA: p_expected_published_id es la versión publicada
-- que el cliente cree vigente cuando abrió el borrador. Si cambió mientras
-- tanto (otro admin publicó), falla ruidoso — nunca pisa en silencio. El
-- `for update` bloquea la fila publicada vigente entre el chequeo y el UPDATE,
-- así que dos publish concurrentes para el mismo origen se serializan y el
-- segundo ve el estado que dejó el primero.
create function public.quote_formula_publish(
  p_draft_id uuid,
  p_expected_published_id uuid,
  p_note text default null
) returns public.quote_formula_versions
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_formula_versions;
  v_current_published_id uuid;
  v_next_version integer;
  v_note text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  select * into v_draft
  from public.quote_formula_versions
  where id = p_draft_id and status = 'draft'
  for update;

  if not found then
    raise exception 'Borrador no encontrado: %', p_draft_id;
  end if;

  select id into v_current_published_id
  from public.quote_formula_versions
  where import_source = v_draft.import_source and status = 'published'
  for update;

  if v_current_published_id is distinct from p_expected_published_id then
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de publicar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  v_note := coalesce(p_note, v_draft.note);
  if v_note is null or length(btrim(v_note)) = 0 then
    raise exception 'Hace falta una nota para publicar';
  end if;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.quote_formula_versions
  where import_source = v_draft.import_source;

  if v_current_published_id is not null then
    update public.quote_formula_versions
    set status = 'archived', superseded_at = now()
    where id = v_current_published_id;
  end if;

  update public.quote_formula_versions
  set status = 'published',
      version = v_next_version,
      note = v_note,
      published_by = auth.uid(),
      published_at = now()
  where id = v_draft.id
  returning * into v_draft;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_draft.id,
    jsonb_build_object('op', 'publish', 'import_source', v_draft.import_source, 'version', v_draft.version, 'note', v_note)
  );

  return v_draft;
end;
$$;

comment on function public.quote_formula_publish(uuid, uuid, text) is
  'Publica un borrador: archiva la publicada vigente y la reemplaza. Optimista — p_expected_published_id es la versión que el cliente cree vigente; si cambió, falla. admin/owner.';

revoke all on function public.quote_formula_publish(uuid, uuid, text) from public;
grant all on function public.quote_formula_publish(uuid, uuid, text) to authenticated;
grant all on function public.quote_formula_publish(uuid, uuid, text) to service_role;

-- 4.3 Revertir — copia append-only. Volver a la v3 crea la v7 con los params
-- de la v3 y source_version_id = v3; la v3 nunca se reactiva. No pasa por
-- draft: es una publicación directa, con su propia nota obligatoria.
create function public.quote_formula_revert(
  p_target_version_id uuid,
  p_note text
) returns public.quote_formula_versions
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role user_role := public.get_my_role();
  v_target public.quote_formula_versions;
  v_current_published_id uuid;
  v_next_version integer;
  v_new public.quote_formula_versions;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  if p_note is null or length(btrim(p_note)) = 0 then
    raise exception 'Hace falta una nota para revertir';
  end if;

  select * into v_target
  from public.quote_formula_versions
  where id = p_target_version_id
  for update;

  if not found then
    raise exception 'Versión no encontrada: %', p_target_version_id;
  end if;

  select id into v_current_published_id
  from public.quote_formula_versions
  where import_source = v_target.import_source and status = 'published'
  for update;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.quote_formula_versions
  where import_source = v_target.import_source;

  if v_current_published_id is not null then
    update public.quote_formula_versions
    set status = 'archived', superseded_at = now()
    where id = v_current_published_id;
  end if;

  insert into public.quote_formula_versions
    (import_source, version, status, params, flags, label, note,
     source_version_id, created_by, published_by, published_at)
  values
    (v_target.import_source, v_next_version, 'published', v_target.params, v_target.flags,
     v_target.label, p_note, v_target.id, auth.uid(), auth.uid(), now())
  returning * into v_new;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_new.id,
    jsonb_build_object('op', 'revert', 'import_source', v_new.import_source, 'version', v_new.version, 'source_version_id', v_target.id, 'note', p_note)
  );

  return v_new;
end;
$$;

comment on function public.quote_formula_revert(uuid, text) is
  'Vuelve atrás publicando una COPIA de p_target_version_id (append-only): nunca reactiva la fila vieja. admin/owner, nota obligatoria.';

revoke all on function public.quote_formula_revert(uuid, text) from public;
grant all on function public.quote_formula_revert(uuid, text) to authenticated;
grant all on function public.quote_formula_revert(uuid, text) to service_role;

-- -----------------------------------------------------------------------------
-- 5. quotes.formula_version_id — FK COMPUESTA
-- -----------------------------------------------------------------------------
-- Nullable a propósito: las cotizaciones anteriores a este feature quedan en
-- NULL ("anterior al versionado"), sin backfill — ver docs/formulas-versionadas.md
-- §5.4. Con MATCH SIMPLE (el default de Postgres), un NULL en formula_version_id
-- desactiva la restricción, así que ese NULL no exige nada del import_source.
alter table public.quotes
  add column formula_version_id uuid;

alter table public.quotes
  add constraint quotes_formula_version_fk
    foreign key (formula_version_id, import_source)
    references public.quote_formula_versions (id, import_source)
    on delete restrict;

create index idx_quotes_formula_version_id on public.quotes (formula_version_id);

comment on column public.quotes.formula_version_id is
  'De qué quote_formula_versions salieron los parámetros por defecto de esta cotización. NULL = anterior al versionado (sin backfill). NO hace falta para reproducir el total — eso ya está en constants_snapshot/china_snapshot — es para explicar y auditar. FK compuesta con import_source: no puede apuntar a la fórmula de otro origen. on delete restrict: una versión referenciada no se puede borrar (tampoco hay política de DELETE).';

-- -----------------------------------------------------------------------------
-- 6. app_settings — columnas versionadas quedan inertes, SIN mirror
-- -----------------------------------------------------------------------------
-- No se modifica ninguna fila ni se quita ninguna columna: siguen ahí con su
-- último valor, y update_quote_constants sigue siendo su único escritor para
-- las 5 claves NO versionadas (3 de tipo de cambio + 2 de presentación). Las
-- 28 de abajo (9 solo USA + 7 solo China + 12 compartidas) quedan comentadas
-- como superseded; borrarlas es un trabajo aparte y posterior (§5.5 y §10 del
-- documento).

-- USA (9)
comment on column public.app_settings.quote_commission is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_documentation is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_fees_percent is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_hybrid_export_cost is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_special_usa_account is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_ga_percent is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_iva_percent is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_ice_percent is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_participation_guarantee_percent is 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';

-- China (7)
comment on column public.app_settings.quote_china_export_docs is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_crane is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_logistics_commission is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_entry_docs is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_ga_percent is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_iva_percent is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_china_ice_percent is 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';

-- Compartidas — hoy leídas por USA y China de la MISMA columna (§1.4 del
-- documento); cada origen queda con su propio valor dentro de params, y la v1
-- de ambos nace con el mismo número que hoy tiene esta columna.
comment on column public.app_settings.quote_gasoline_dp_factor is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_transfer_percent is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_sure_percent is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_flete is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_gto_pto is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_gto_garage is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_utility is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_policy_garage_invoice is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_policy_agencia is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_policy_gas_and_sao is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_policy_sales_invoice is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
comment on column public.app_settings.quote_policy_storage is 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';

-- -----------------------------------------------------------------------------
-- 7. Semilla — 3 versiones v1 publicadas, LEYENDO app_settings
-- -----------------------------------------------------------------------------
-- Sin hardcodear números: local y producción quedan cada una con los suyos.
-- WHERE NOT EXISTS la vuelve idempotente (reaplicar esta migración, o el
-- espejo del seed local, no duplica). Si app_settings todavía no tiene fila
-- (ver cabecera: `db reset` local en el momento en que corren las
-- migraciones) el `FROM s` queda vacío y esto no inserta nada — lo completa
-- supabase/seed/01_base.sql después de insertar esa fila.
with s as (select * from public.app_settings where id = 1)
insert into public.quote_formula_versions
  (import_source, version, status, params, note, published_at)
select
  'usa', 1, 'published',
  jsonb_build_object(
    'quote_commission', s.quote_commission,
    'quote_documentation', s.quote_documentation,
    'quote_fees_percent', s.quote_fees_percent,
    'quote_hybrid_export_cost', s.quote_hybrid_export_cost,
    'quote_special_usa_account', s.quote_special_usa_account,
    'quote_ga_percent', s.quote_ga_percent,
    'quote_iva_percent', s.quote_iva_percent,
    'quote_ice_percent', s.quote_ice_percent,
    'quote_participation_guarantee_percent', s.quote_participation_guarantee_percent,
    'quote_gasoline_dp_factor', s.quote_gasoline_dp_factor,
    'quote_transfer_percent', s.quote_transfer_percent,
    'quote_sure_percent', s.quote_sure_percent,
    'quote_flete', s.quote_flete,
    'quote_gto_pto', s.quote_gto_pto,
    'quote_gto_garage', s.quote_gto_garage,
    'quote_utility', s.quote_utility,
    'quote_policy_garage_invoice', s.quote_policy_garage_invoice,
    'quote_policy_agencia', s.quote_policy_agencia,
    'quote_policy_gas_and_sao', s.quote_policy_gas_and_sao,
    'quote_policy_sales_invoice', s.quote_policy_sales_invoice,
    'quote_policy_storage', s.quote_policy_storage
  ),
  'Versión inicial: migrada desde app_settings al crear el versionado (20260827000000).',
  now()
from s
where not exists (select 1 from public.quote_formula_versions where import_source = 'usa')

union all

select
  'china', 1, 'published',
  jsonb_build_object(
    'quote_china_export_docs', s.quote_china_export_docs,
    'quote_china_crane', s.quote_china_crane,
    'quote_china_logistics_commission', s.quote_china_logistics_commission,
    'quote_china_entry_docs', s.quote_china_entry_docs,
    'quote_china_ga_percent', s.quote_china_ga_percent,
    'quote_china_iva_percent', s.quote_china_iva_percent,
    'quote_china_ice_percent', s.quote_china_ice_percent,
    'quote_gasoline_dp_factor', s.quote_gasoline_dp_factor,
    'quote_transfer_percent', s.quote_transfer_percent,
    'quote_sure_percent', s.quote_sure_percent,
    'quote_flete', s.quote_flete,
    'quote_gto_pto', s.quote_gto_pto,
    'quote_gto_garage', s.quote_gto_garage,
    'quote_utility', s.quote_utility,
    'quote_policy_garage_invoice', s.quote_policy_garage_invoice,
    'quote_policy_agencia', s.quote_policy_agencia,
    'quote_policy_gas_and_sao', s.quote_policy_gas_and_sao,
    'quote_policy_sales_invoice', s.quote_policy_sales_invoice,
    'quote_policy_storage', s.quote_policy_storage
  ),
  'Versión inicial: migrada desde app_settings al crear el versionado (20260827000000).',
  now()
from s
where not exists (select 1 from public.quote_formula_versions where import_source = 'china')

union all

select
  'office', 1, 'published', '{}'::jsonb,
  'Versión inicial: Oficina no tiene parámetros versionables (una venta en plaza no importa nada). Ver docs/formulas-versionadas.md §9.',
  now()
from s
where not exists (select 1 from public.quote_formula_versions where import_source = 'office');
