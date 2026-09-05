-- ═══════════════════════════════════════════════════════════════════════════
-- Cierre de escritura sobre leads: el rol deja de dar bypass de ESCRITURA.
--
-- Hasta acá, "leads: editar" y todo lo que colgaba de can_access_lead()
-- (follow_ups/opportunities/lead_tag_assignments/vehicle_interests insertar,
-- lead_phones, update_lead_phone, share_lead, unshare_lead,
-- transfer_lead_ownership) heredaban el bypass admin/owner de la LECTURA,
-- porque can_access_lead() sirve a los dos casos a la vez. can_access_lead()
-- NO se toca: sigue siendo el predicado de lectura, con su bypass, tal cual
-- hoy. Lo que se hace es bifurcar: un predicado nuevo, can_write_lead(), que
-- NUNCA mira el rol.
--
-- can_write_lead() no es un mecanismo nuevo — es la cuarta implementación del
-- mismo predicado que ya usan, sin bypass, get_lead_phone() ("Todos los demás
-- (incluyendo admin y owner) reciben número enmascarado"), leads_safe.phone_visible
-- y search_leads_scoped() (que evita a propósito can_access_lead() por lo
-- mismo, ver 20260828080000). Acá se nombra y se reutiliza en todos los
-- caminos de escritura en vez de reimplementarse una quinta vez.
--
-- QUÉ CIERRA (pierde el bypass de rol):
--   - leads: editar                              (ahora can_write_lead)
--   - update_lead_phone()                        (bypass vivía en el cuerpo)
--   - lead_phones: insertar / eliminar            (DELETE era admin/owner-only:
--                                                  se ABRE al predicado nuevo,
--                                                  o los teléfonos auxiliares
--                                                  quedan imborrables para
--                                                  cualquier no-admin)
--   - follow_ups: insertar                        (can_access_lead → can_write_lead)
--   - follow_ups: editar / eliminar               (pierde SOLO la rama de rol;
--                                                  advisor_id=uid / is_lead_owner
--                                                  quedan igual)
--   - opportunities: insertar                     (idem — Y el cuerpo de
--                                                  create_opportunity(), que es
--                                                  quien realmente decide: es
--                                                  SECURITY DEFINER y su INSERT
--                                                  nunca pasa por esta policy)
--   - lead_tag_assignments: insertar              (idem)
--   - lead_tag_assignments: eliminar              (hoy NO miraba el lead en
--                                                  absoluto, solo la etiqueta;
--                                                  se le agrega can_write_lead)
--   - vehicle_interests: insertar                 (idem)
--   - share_lead() / unshare_lead()               (pierden la rama admin/owner
--                                                  entera — queda solo
--                                                  is_lead_owner(), el dueño
--                                                  real del lead)
--   - transfer_lead_ownership()                   (pierde 'admin'; conserva
--                                                  'owner' — el dueño del
--                                                  sistema sigue pudiendo
--                                                  reasignar cualquier lead,
--                                                  admin ya no)
--
-- QUÉ NO SE TOCA (decisión explícita, no un olvido):
--   - can_access_lead() y todo lo que la usa para LECTURA (leads: leer,
--     opportunities: leer, vehicle_interests: leer, vehicle_leads: leer, etc.)
--   - opportunities: editar / eliminar (cambiar etapa) — sigue admin/owner OR
--     advisor_id=auth.uid() de la propia oportunidad. No es un predicado de
--     acceso al lead, es de la oportunidad puntual, y no estaba en el alcance.
--   - vehicle_interests: editar / eliminar — misma razón.
--   - reassign_advisor(), el catálogo de lead_origins, create_lead(),
--     acquire_inactive_lead() y las tres marcas por usuario (favoritos,
--     tachado, visitado): no gobiernan escritura de OTRO sobre un lead ajeno,
--     o ya estaban bien.
--   - leads: admin/owner eliminar — la política queda huérfana como ya
--     estaba (sin action ni RPC que la ejerza); no se construye borrado nuevo.
--
-- ADEMÁS: leads.created_by pasa a ser inmutable por trigger. Ahora que es una
-- de las dos patas del permiso (junto con lead_advisors), reescribirlo por
-- UPDATE directo sería reabrir el candado desde adentro — "leads: editar" no
-- tenía WITH CHECK propio y el USING reusado no lo impedía.
--
-- No se necesita migrar datos: lead_advisors ya gobernaba la escritura de
-- lead_phones (la única tabla que ya la consultaba directo); todo lo demás
-- solo agrega el chequeo del creador como defensa en profundidad (igual que
-- getOwnedLeadIds ya hace del lado de la app).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── El predicado nuevo ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    exists (
      select 1 from public.leads
      where id = p_lead_id and created_by = auth.uid()
    )
    or exists (
      select 1 from public.lead_advisors
      where lead_id    = p_lead_id
        and advisor_id = auth.uid()
        and revoked_at is null
    );
$$;

ALTER FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") IS
  'Predicado de ESCRITURA sobre un lead: creador (leads.created_by) o asesor
  con acceso vigente en lead_advisors (revoked_at is null). El rol NUNCA
  entra — a diferencia de can_access_lead() (lectura), que sí bypassea
  admin/owner. Son predicados hermanos que se bifurcan a propósito: mismo
  chequeo de lead_advisors, uno con bypass de rol y otro sin él. No editar
  can_access_lead() para "cerrarla": eso le quitaría también la lectura a
  admin/owner, que conservan.';

REVOKE ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") TO "service_role";

-- ── created_by inmutable ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."lock_lead_created_by"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'leads.created_by es inmutable';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."lock_lead_created_by"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."lock_lead_created_by"() IS
  'Bloquea reescribir leads.created_by por UPDATE. Ahora que created_by es una
  de las dos patas de can_write_lead(), dejarlo mutable por "leads: editar"
  (que no tenía WITH CHECK propio) habría permitido a cualquier co-asesor
  cambiarse a sí mismo el creador y abrir el candado desde adentro.';

REVOKE ALL ON FUNCTION "public"."lock_lead_created_by"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."lock_lead_created_by"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."lock_lead_created_by"() TO "service_role";

CREATE TRIGGER "trg_leads_lock_created_by" BEFORE UPDATE ON "public"."leads"
  FOR EACH ROW EXECUTE FUNCTION "public"."lock_lead_created_by"();

-- ── leads: editar ────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "leads: editar" ON "public"."leads";

CREATE POLICY "leads: editar" ON "public"."leads" FOR UPDATE TO "authenticated"
  USING ((("deleted_at" IS NULL) AND "public"."can_write_lead"("id")))
  WITH CHECK ((("deleted_at" IS NULL) AND "public"."can_write_lead"("id")));

-- ── update_lead_phone(): el bypass vivía en el cuerpo, no en RLS ────────────

CREATE OR REPLACE FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_lead        public.leads;
  v_conflict    public.leads;
begin
  -- 1. Autenticación básica
  if v_caller is null then
    raise exception 'No autenticado';
  end if;

  -- 2. Cargar el lead objetivo (también valida que exista y no esté borrado)
  select * into v_lead
  from public.leads
  where id = p_lead_id and deleted_at is null;

  if not found then
    raise exception 'Lead no encontrado';
  end if;

  -- 3. Permiso: mismo predicado que "leads: editar" — ver can_write_lead().
  --    El rol ya no participa: admin/owner pierden el bypass de escritura,
  --    conservan lectura vía can_access_lead().
  if not public.can_write_lead(p_lead_id) then
    raise exception 'Sin acceso a este lead';
  end if;

  -- 4. Bloqueo del usuario
  if (select coalesce(is_blocked, false) from public.profiles where id = v_caller) then
    raise exception 'Usuario bloqueado';
  end if;

  -- 5. Teléfono sin cambio → noop limpio
  if v_lead.primary_phone = p_new_phone then
    return jsonb_build_object('success', true, 'changed', false);
  end if;

  -- 6. Detección de duplicado (mismo patrón que create_lead)
  select * into v_conflict
  from public.leads
  where primary_phone = p_new_phone
    and deleted_at is null
    and id <> p_lead_id        -- excluir el propio lead
  limit 1;

  if found then
    -- Reutiliza la misma lógica de notificación al creador del lead existente
    return public.notify_duplicate_lead_attempt(v_conflict.id, v_caller);
  end if;

  -- 7. Actualizar
  begin
    update public.leads
    set primary_phone = p_new_phone
    where id = p_lead_id;
  exception
    -- Carrera: otro asesor lo insertó/actualizó entre el SELECT y el UPDATE
    when unique_violation then
      select * into v_conflict
      from public.leads
      where primary_phone = p_new_phone
        and deleted_at is null
        and id <> p_lead_id
      limit 1;

      return public.notify_duplicate_lead_attempt(v_conflict.id, v_caller);
  end;

  -- 8. El trigger trg_log_leads (log_lead_changes) ya registra el UPDATE
  --    en audit_logs automáticamente, no hace falta insert manual aquí.

  return jsonb_build_object('success', true, 'changed', true);
end;
$$;

-- ── lead_phones: insertar / eliminar ─────────────────────────────────────────
-- "editar" (UPDATE) queda TAL CUAL — no está en el alcance de este cierre y
-- hoy no tiene ningún llamador desde la app (los teléfonos se insertan/borran,
-- nunca se actualizan in place).

DROP POLICY IF EXISTS "lead_phones: insertar con acceso" ON "public"."lead_phones";

CREATE POLICY "lead_phones: insertar con acceso" ON "public"."lead_phones" FOR INSERT TO "authenticated"
  WITH CHECK ("public"."can_write_lead"("lead_id"));

-- Renombrada: "admin/owner" ya no describe el predicado. Mismo criterio que
-- "insertar con acceso"/"editar con acceso" — sin esto, syncAuxPhones() no
-- podía borrar el teléfono auxiliar de un lead propio y el DELETE fallaba en
-- silencio (0 filas, sin error, `{ ok: true }` de mentira).
DROP POLICY IF EXISTS "lead_phones: eliminar admin/owner" ON "public"."lead_phones";

CREATE POLICY "lead_phones: eliminar con acceso" ON "public"."lead_phones" FOR DELETE TO "authenticated"
  USING ("public"."can_write_lead"("lead_id"));

-- ── follow_ups: insertar / editar / eliminar ─────────────────────────────────

DROP POLICY IF EXISTS "follow_ups: insertar" ON "public"."follow_ups";

CREATE POLICY "follow_ups: insertar" ON "public"."follow_ups" FOR INSERT TO "authenticated"
  WITH CHECK (("public"."can_write_lead"("lead_id") AND ("advisor_id" = "auth"."uid"())));

DROP POLICY IF EXISTS "follow_ups: editar" ON "public"."follow_ups";

CREATE POLICY "follow_ups: editar" ON "public"."follow_ups" FOR UPDATE TO "authenticated"
  USING ((("deleted_at" IS NULL) AND (("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id"))))
  WITH CHECK ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id")));

DROP POLICY IF EXISTS "follow_ups: eliminar" ON "public"."follow_ups";

CREATE POLICY "follow_ups: eliminar" ON "public"."follow_ups" FOR DELETE TO "authenticated"
  USING ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id")));

-- ── opportunities: insertar (policy + el RPC que de verdad manda) ───────────
-- create_opportunity() es SECURITY DEFINER: su INSERT corre como el dueño de
-- la función y NUNCA pasa por esta policy. El chequeo real vive en su propio
-- cuerpo (can_access_lead), así que hay que tocar los dos — la policy queda
-- como defensa en profundidad ante un insert crudo por PostgREST.

DROP POLICY IF EXISTS "opportunities: insertar" ON "public"."opportunities";

CREATE POLICY "opportunities: insertar" ON "public"."opportunities" FOR INSERT TO "authenticated"
  WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_write_lead"("lead_id")));

CREATE OR REPLACE FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid" DEFAULT NULL::"uuid", "p_title" "text" DEFAULT NULL::"text", "p_notes" "text" DEFAULT NULL::"text", "p_pipeline_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_pipeline uuid;
  v_stage    uuid;
  v_id       uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;
  if not public.can_write_lead(p_lead_id) then raise exception 'Sin acceso a este lead'; end if;

  if p_pipeline_id is not null then
    if not exists (select 1 from public.pipelines
                   where id = p_pipeline_id and owner_id = v_caller) then
      raise exception 'El embudo no te pertenece';
    end if;
    v_pipeline := p_pipeline_id;
  else
    select id into v_pipeline from public.pipelines
     where owner_id = v_caller and is_default limit 1;
    if v_pipeline is null then
      v_pipeline := public.seed_default_pipeline(v_caller);
    end if;
  end if;

  select id into v_stage from public.pipeline_stages
   where pipeline_id = v_pipeline and is_initial limit 1;
  if v_stage is null then
    select id into v_stage from public.pipeline_stages
     where pipeline_id = v_pipeline order by sort_order limit 1;
  end if;

  insert into public.opportunities
    (lead_id, vehicle_id, advisor_id, pipeline_id, stage_id, status, title, notes, created_by, last_activity_at)
  values
    (p_lead_id, p_vehicle_id, v_caller, v_pipeline, v_stage, 'open', p_title, p_notes, v_caller, now())
  returning id into v_id;

  if v_stage is not null then
    insert into public.opportunity_state_history (opportunity_id, to_state_id, changed_by, note)
    values (v_id, v_stage, v_caller, 'Oportunidad creada');
  end if;
  return v_id;
end; $$;

-- ── lead_tag_assignments: insertar / eliminar ────────────────────────────────

DROP POLICY IF EXISTS "lead_tag_assignments: insertar" ON "public"."lead_tag_assignments";

CREATE POLICY "lead_tag_assignments: insertar" ON "public"."lead_tag_assignments" FOR INSERT TO "authenticated"
  WITH CHECK (((EXISTS ( SELECT 1
     FROM "public"."lead_tags" "t"
    WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))) AND "public"."can_write_lead"("lead_id")));

-- Hoy solo miraba que la etiqueta fuera propia, nunca el lead: se le agrega
-- el predicado (unassignTagFromLead() no lo validaba en ningún lado).
DROP POLICY IF EXISTS "lead_tag_assignments: eliminar" ON "public"."lead_tag_assignments";

CREATE POLICY "lead_tag_assignments: eliminar" ON "public"."lead_tag_assignments" FOR DELETE TO "authenticated"
  USING (((EXISTS ( SELECT 1
     FROM "public"."lead_tags" "t"
    WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))) AND "public"."can_write_lead"("lead_id")));

-- ── vehicle_interests: insertar ──────────────────────────────────────────────
-- "editar"/"eliminar" (desactivar un interés) quedan TAL CUAL — no están en
-- el alcance de este cierre.

DROP POLICY IF EXISTS "vehicle_interests: insertar" ON "public"."vehicle_interests";

CREATE POLICY "vehicle_interests: insertar" ON "public"."vehicle_interests" FOR INSERT TO "authenticated"
  WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_write_lead"("lead_id")));

-- ── share_lead() / unshare_lead(): pierden la rama admin/owner entera ──────

CREATE OR REPLACE FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Solo el dueño real del lead (access_type='owner' vigente). Ni admin ni
  -- owner del sistema tienen bypass acá: compartir es del dueño del lead.
  if not public.is_lead_owner(p_lead_id) then
    raise exception 'Solo el dueño del lead puede compartirlo';
  end if;

  if p_advisor_id = v_caller then
    raise exception 'No puedes compartirte el lead a ti mismo';
  end if;

  insert into public.lead_advisors (lead_id, advisor_id, access_type, shared_by)
  values (p_lead_id, p_advisor_id, 'shared', v_caller)
  on conflict (lead_id, advisor_id) do update
    set revoked_at = null, access_type = 'shared', shared_by = v_caller;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_shared', v_caller, 'leads', p_lead_id,
          jsonb_build_object('shared_with', p_advisor_id));
end;
$$;

CREATE OR REPLACE FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_access_type text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select access_type into v_access_type
  from public.lead_advisors
  where lead_id = p_lead_id and advisor_id = p_advisor_id and revoked_at is null;

  if not found then raise exception 'El asesor no tiene acceso activo a este lead'; end if;

  if v_access_type = 'inactivity' then
    raise exception 'No se puede revocar un acceso obtenido por inactividad';
  end if;

  -- Mismo criterio que share_lead(): solo el dueño real del lead.
  if not public.is_lead_owner(p_lead_id) then
    raise exception 'Sin permiso para revocar acceso a este lead';
  end if;

  update public.lead_advisors
  set revoked_at = now(), revoked_by = v_caller
  where lead_id = p_lead_id and advisor_id = p_advisor_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_unshared', v_caller, 'leads', p_lead_id,
          jsonb_build_object('unshared_from', p_advisor_id));
end;
$$;

-- ── transfer_lead_ownership(): pierde 'admin', conserva 'owner' ────────────
-- Asimetría deliberada con share/unshare: el dueño DEL SISTEMA (rol 'owner',
-- uno solo, ver get_owner_id()) conserva la capacidad de reasignar cualquier
-- lead — es la autoridad final para eso, y es el mecanismo que sostiene
-- reassign_advisor()/​"/configuracion/equipo" cuando el saliente no puede
-- gestionar su propia salida. 'admin' pierde el bypass igual que en
-- share/unshare.

CREATE OR REPLACE FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_lead        public.leads;
  v_target      public.profiles;
  v_old_owner   uuid;
  v_opps        int := 0;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;

  select * into v_lead from public.leads
   where id = p_lead_id and deleted_at is null;
  if not found then raise exception 'Lead no encontrado'; end if;

  -- Permiso: dueño actual del lead, o el owner del sistema (no admin).
  if v_caller_role <> 'owner' and not public.is_lead_owner(p_lead_id) then
    raise exception 'Solo el dueño del lead o el owner del sistema puede transferir la propiedad';
  end if;

  -- Validar asesor destino
  select * into v_target from public.profiles where id = p_to_advisor_id;
  if not found then raise exception 'Asesor destino no encontrado'; end if;
  if coalesce(v_target.is_blocked, false) then raise exception 'El asesor destino está bloqueado'; end if;
  if not v_target.is_active then raise exception 'El asesor destino no está activo'; end if;
  if v_target.role not in ('advisor','admin','owner') then
    raise exception 'El destino no es un asesor válido';
  end if;

  -- Dueño actual (defensivo: podría no existir en datos inconsistentes)
  select advisor_id into v_old_owner from public.lead_advisors
   where lead_id = p_lead_id and access_type = 'owner' and revoked_at is null
   limit 1;

  if v_old_owner = p_to_advisor_id then
    raise exception 'El asesor destino ya es el dueño de este lead';
  end if;

  -- Degradar al dueño saliente a 'shared' (conserva acceso)
  if v_old_owner is not null then
    update public.lead_advisors
       set access_type = 'shared', shared_by = v_caller, revoked_at = null
     where lead_id = p_lead_id and advisor_id = v_old_owner;
  end if;

  -- Promover al nuevo dueño (reactiva si tenía acceso por shared/inactivity)
  insert into public.lead_advisors (lead_id, advisor_id, access_type)
  values (p_lead_id, p_to_advisor_id, 'owner')
  on conflict (lead_id, advisor_id) do update
    set access_type = 'owner', revoked_at = null, shared_by = null, acquired_at = now();

  -- Reasignar las oportunidades del dueño saliente al nuevo dueño
  if v_old_owner is not null then
    update public.opportunities
       set advisor_id = p_to_advisor_id
     where lead_id = p_lead_id
       and advisor_id = v_old_owner
       and deleted_at is null;
    get diagnostics v_opps = row_count;
  end if;

  -- Auditoría
  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('lead_transferred', v_caller, 'leads', p_lead_id,
          jsonb_build_object('from_advisor', v_old_owner),
          jsonb_build_object('to_advisor', p_to_advisor_id));

  -- Avisar al nuevo dueño (si no es quien ejecuta la acción)
  if p_to_advisor_id is distinct from v_caller then
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (p_to_advisor_id, 'lead_shared', 'Te transfirieron un lead',
            'Ahora eres el dueño del lead "' || v_lead.full_name || '".',
            'leads', p_lead_id);
  end if;

  return jsonb_build_object(
    'success',                  true,
    'lead_id',                  p_lead_id,
    'previous_owner',           v_old_owner,
    'new_owner',                p_to_advisor_id,
    'opportunities_reassigned', v_opps
  );
end; $$;
