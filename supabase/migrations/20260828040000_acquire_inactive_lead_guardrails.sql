-- ═══════════════════════════════════════════════════════════════════════════
-- F3 (docs/buscador-global.md §11) — acquire_inactive_lead() conserva la
-- capacidad, pierde el sigilo y la escala.
--
-- La regla de negocio (liberar leads dormidos) es deliberada y se mantiene: un
-- asesor puede seguir adquiriendo leads inactivos. Lo que estaba abierto:
--
--   1. Se invoca directo por PostgREST sobre cualquier id, y los ids son
--      enumerables ("quotes: leer" es USING(true) y quotes.lead_id es un
--      catálogo abierto de ids de lead). Adquirir inserta al llamante en
--      lead_advisors, y desde ahí get_lead_phone() entrega el número completo:
--      es la ruta más corta de "asesor cualquiera" a "teléfono de un lead ajeno".
--   2. No avisaba a nadie. El flujo de duplicados sí notifica al asesor
--      original; éste, que le saca el lead, no.
--   3. Sin freno: un script vaciaba la base de leads dormidos en un minuto.
--   4. La regla de los 3 meses se decidía con leads.last_follow_up_at, una
--      columna denormalizada cuya staleness ya fue aceptada como tolerable
--      (ver 20260828020000). Y con `last_follow_up_at IS NULL` un lead creado
--      hace cinco minutos, sin seguimientos todavía, era adquirible.
--
-- No se afloja ninguna RLS. No hace falta un valor nuevo de log_action ni de
-- notification_type, así que esta migración no se parte en dos (la lección de
-- 20260827020000/20260827020001 no aplica).
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  -- Techo por asesor en una ventana móvil de 24 h. No frena a quien reclama un
  -- lead dormido de verdad (es una acción rara, de a una); sí frena el barrido:
  -- 60 leads pasan de un minuto a 12 días, dejando 60 notificaciones y 60
  -- filas de auditoría por el camino. Mismo criterio que el anti-spam de 30
  -- minutos de notify_duplicate_lead_attempt(): una constante en el cuerpo, no
  -- una tabla de configuración.
  c_max_per_day   constant integer := 5;
  v_lead          public.leads;
  v_caller        uuid := auth.uid();
  v_caller_name   text;
  v_last_activity timestamptz;
  v_recent        integer;
  v_previous      uuid[];
  v_recipient     uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  select * into v_lead from public.leads
  where id = p_lead_id and deleted_at is null;
  if not found then raise exception 'Lead no encontrado'; end if;

  if v_lead.created_by = v_caller then
    raise exception 'Eres el creador original de este lead';
  end if;

  if exists (
    select 1 from public.lead_advisors
    where lead_id = p_lead_id and advisor_id = v_caller and revoked_at is null
  ) then
    raise exception 'Ya tienes acceso activo a este lead';
  end if;

  -- ── La regla de los 3 meses, verificada del lado del servidor ─────────────
  -- Contra follow_ups (la fuente), no contra la columna denormalizada. Y sin
  -- seguimientos la referencia es leads.created_at: "nunca tuvo actividad" no
  -- es lo mismo que "está dormido", y un lead recién creado no se toca.
  select max(happened_at) into v_last_activity
  from public.follow_ups
  where lead_id = p_lead_id and deleted_at is null;

  if coalesce(v_last_activity, v_lead.created_at) > now() - interval '3 months' then
    if v_last_activity is null then
      -- Mensaje propio: "actividad reciente" sobre un lead que no tuvo NINGUNA
      -- actividad manda al asesor a buscar un seguimiento que no existe.
      raise exception 'El lead se creó hace menos de 3 meses y no está disponible';
    end if;
    raise exception 'El lead tiene actividad reciente y no está disponible';
  end if;

  -- ── Freno de volumen ──────────────────────────────────────────────────────
  -- Se cuenta sobre lead_advisors, que es la fuente de verdad de lo adquirido,
  -- en vez de sobre audit_logs (donde 'lead_transferred' también lo escriben
  -- las transferencias reales).
  select count(*) into v_recent
  from public.lead_advisors
  where advisor_id  = v_caller
    and access_type = 'inactivity'
    and revoked_at is null
    and acquired_at > now() - interval '24 hours';

  if v_recent >= c_max_per_day then
    raise exception
      'Alcanzaste el límite de % leads adquiridos por inactividad en 24 horas. Pedile el lead a su asesor o a un administrador.',
      c_max_per_day;
  end if;

  -- Quiénes dejan de tenerlo en exclusiva — se calcula ANTES de insertar la
  -- fila del llamante, para no incluirlo a él.
  select coalesce(array_agg(distinct s.a), '{}'::uuid[])
    into v_previous
    from (
      select v_lead.created_by as a
      union
      select la.advisor_id
        from public.lead_advisors la
       where la.lead_id = p_lead_id and la.revoked_at is null
    ) s
   where s.a is not null and s.a <> v_caller;

  insert into public.lead_advisors (lead_id, advisor_id, access_type)
  values (p_lead_id, v_caller, 'inactivity')
  on conflict (lead_id, advisor_id) do update
    set access_type = 'inactivity', revoked_at = null, acquired_at = now();

  -- ── Rastro ────────────────────────────────────────────────────────────────
  -- 'lead_transferred' ya existía; new_data es lo que distingue una
  -- adquisición por inactividad de una transferencia deliberada, sin tener que
  -- agregarle un valor al enum log_action.
  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_transferred', v_caller, 'leads', p_lead_id,
          jsonb_build_object(
            'reason',                'inactivity',
            'previous_advisors',     to_jsonb(v_previous),
            'inactive_since',        v_last_activity,
            'lead_created_at',       v_lead.created_at,
            'acquisitions_last_24h', v_recent + 1
          ));

  -- ── Aviso, por el mismo canal que el resto del repo ───────────────────────
  -- type='general' es el precedente de notify_duplicate_lead_attempt() para un
  -- aviso de lead sin tipo propio. El cuerpo NO lleva el teléfono del lead.
  select full_name into v_caller_name from public.profiles where id = v_caller;

  foreach v_recipient in array v_previous loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_recipient,
      'general',
      'Te tomaron un lead por inactividad',
      coalesce(v_caller_name, 'Otro asesor')
        || ' adquirió el lead "' || v_lead.full_name || '" por falta de seguimiento'
        || case
             when v_last_activity is null
               then ' desde que se creó (' || to_char(v_lead.created_at, 'DD/MM/YYYY') || ').'
             else ' desde el ' || to_char(v_last_activity, 'DD/MM/YYYY') || '.'
           end,
      'leads',
      p_lead_id
    );
  end loop;
end;
$$;


ALTER FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") IS
'Le da acceso al llamante sobre un lead dormido (sin seguimiento vigente en 3 meses, contados contra follow_ups y, si no hay ninguno, contra leads.created_at). Escribe lead_advisors con access_type=inactivity, deja rastro en audit_logs (lead_transferred + new_data.reason=inactivity) y notifica a todos los que lo tenian (creador + asesores vigentes).

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Cae del lado bueno: opera sobre UNA fila que el llamante nombro por id y no devuelve ningun conjunto. Es DEFINER porque tiene que escribir lead_advisors sobre un lead que la RLS del llamante todavia le esconde — ese es justamente el trabajo. Lo que NO puede hacer, y por eso los guardarrailes: pasar inadvertida (notifica y audita) ni correr en volumen (techo de 5 por asesor en 24 h). Un intento rechazado por el techo no deja rastro: el raise aborta la transaccion y con ella cualquier insert; el rastro son las 5 que si entraron.';
