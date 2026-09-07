-- =============================================================================
-- 20260907000000 — Cargar versión anterior en el borrador + descartar borrador
-- -----------------------------------------------------------------------------
-- `/configuracion/cotizacion` reemplaza "Revertir a esta versión" (publicaba
-- una copia NUEVA directo, un solo prompt de motivo) por un flujo de dos
-- pasos: cargar los params de una versión vieja en el ÚNICO borrador del
-- origen (editable) y publicar después con el flujo normal
-- (`quote_formula_publish`, que ya pide nota y muestra antes/después).
--
-- Qué trae:
--   1. `quote_formula_save_draft` gana `p_source_version_id` opcional: sin él,
--      comportamiento idéntico a hoy (source_version_id = la publicada
--      vigente). Con él, deja fijado el `source_version_id` a la versión que
--      se está cargando — necesario para que `isRevertCopy`
--      (`formula-history-list.tsx`, docs/formulas-versionadas.md §6) siga
--      marcando "(copia de la vM)" cuando este borrador termine publicado.
--   2. `quote_formula_discard_draft` — nueva RPC, mismo candado optimista que
--      `quote_formula_publish` (compara la publicada vigente contra la que el
--      cliente cree vigente, `for update` de por medio), pero en vez de
--      promover el borrador lo borra. Es el único borrado que el modelo de
--      docs/formulas-versionadas.md §6 admite: un borrador nunca se publicó y
--      ninguna cotización lo referencia por `quotes.formula_version_id`.
--   3. `drop function quote_formula_revert` — sin llamadores tras este cambio;
--      la action `revertFormulaVersion` que la llamaba se elimina en el mismo
--      commit.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. quote_formula_save_draft — agrega p_source_version_id (opcional, al final)
-- -----------------------------------------------------------------------------
-- OJO: `CREATE OR REPLACE FUNCTION` NO alcanza acá. Postgres identifica una
-- función por nombre + lista de TIPOS de argumentos; agregar un parámetro
-- nuevo (aunque tenga DEFAULT) cambia esa lista, así que `CREATE OR REPLACE`
-- no reemplaza la función de 5 argumentos, crea un SEGUNDO overload de 6 —
-- confirmado con `\df` contra la base local tras un primer intento de esta
-- migración. Hay que borrar la firma vieja primero.
drop function if exists public.quote_formula_save_draft(text, jsonb, text, text, jsonb);

create function public.quote_formula_save_draft(
  p_source text,
  p_params jsonb,
  p_label  text default null,
  p_note   text default null,
  p_flags  jsonb default '{}'::jsonb,
  p_source_version_id uuid default null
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
        note   = p_note,
        source_version_id = coalesce(p_source_version_id, source_version_id)
    where id = v_id;
  else
    select id into v_published_id
    from public.quote_formula_versions
    where import_source = p_source and status = 'published';

    insert into public.quote_formula_versions
      (import_source, status, params, flags, label, note, source_version_id, created_by)
    values
      (p_source, 'draft', p_params, coalesce(p_flags, '{}'::jsonb), p_label, p_note,
       coalesce(p_source_version_id, v_published_id), auth.uid())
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

comment on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb, uuid) is
  'Crea o sobreescribe el borrador (a lo sumo uno por origen) de quote_formula_versions. admin/owner, igual que update_quote_constants. p_source_version_id opcional: si se pasa (cargar una versión vieja en el borrador), fija de qué versión salió; si no, se usa la publicada vigente.';

-- Objeto NUEVO (la firma vieja se borró arriba): sin estos GRANT explícitos
-- no hereda los privilegios de la función anterior.
revoke all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb, uuid) from public;
grant all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb, uuid) to authenticated;
grant all on function public.quote_formula_save_draft(text, jsonb, text, text, jsonb, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 2. quote_formula_discard_draft — descartar el borrador único de un origen
-- -----------------------------------------------------------------------------
-- Mismo candado optimista que quote_formula_publish: el `for update` sobre la
-- publicada vigente serializa contra un publish concurrente del mismo origen,
-- y si la publicada vigente no es la que el cliente esperaba, falla ruidoso en
-- vez de borrar sobre un estado que el cliente no vio. A diferencia de
-- publish/save_draft, esto no tiene contraparte de "pisar en silencio" que
-- cuidar del lado de un borrador ajeno — el índice `qfv_one_draft_uq` ya
-- garantiza que sólo hay uno por origen — pero si la publicada cambió
-- mientras se armaba la confirmación en pantalla, avisa antes de borrar.
create function public.quote_formula_discard_draft(
  p_draft_id uuid,
  p_expected_published_id uuid
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_formula_versions;
  v_current_published_id uuid;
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
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de descartar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  delete from public.quote_formula_versions where id = v_draft.id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_draft.id,
    jsonb_build_object('op', 'discard_draft', 'import_source', v_draft.import_source)
  );
end;
$$;

comment on function public.quote_formula_discard_draft(uuid, uuid) is
  'Borra el borrador único de un origen (nunca se publicó, ninguna cotización lo referencia — el único borrado que docs/formulas-versionadas.md §6 admite). Optimista, mismo candado que quote_formula_publish. admin/owner.';

revoke all on function public.quote_formula_discard_draft(uuid, uuid) from public;
grant all on function public.quote_formula_discard_draft(uuid, uuid) to authenticated;
grant all on function public.quote_formula_discard_draft(uuid, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 3. quote_formula_revert — eliminada, sin llamadores tras este cambio
-- -----------------------------------------------------------------------------
drop function if exists public.quote_formula_revert(uuid, text);
