-- Extrae la condición de "lead dormido" (3 meses sin seguimiento, con
-- fallback a leads.created_at) a is_lead_dormant(), única fuente que ahora
-- comparten check_lead_phone() y acquire_inactive_lead(): antes vivía sólo
-- inline dentro de acquire_inactive_lead. Agrega claim_lead_by_phone(), que
-- resuelve el lead por teléfono del lado del servidor (nunca recibe un
-- lead_id del cliente) y delega el resto — creador, acceso vigente,
-- dormancia, techo de 5/24h, auditoría, notificación — en
-- acquire_inactive_lead() sin reimplementar ninguna de esas reglas.
-- Ver docs/DECISIONES.md#2026-09-09 (entrada de claim_lead_by_phone) para
-- qué se acepta revelar en el booleano nuevo de check_lead_phone().

CREATE OR REPLACE FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from public.leads l
    where l.id = p_lead_id
      and l.deleted_at is null
      and coalesce(
            (select max(f.happened_at)
               from public.follow_ups f
              where f.lead_id = l.id and f.deleted_at is null),
            l.created_at
          ) <= now() - interval '3 months'
  );
$$;


ALTER FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") IS 'Única fuente de la regla de "lead dormido": sin seguimiento en los últimos 3 meses contra follow_ups.happened_at, y si no hay ninguno, contra leads.created_at. La usan check_lead_phone() (para decidir el booleano reclaimable de un lead fuera de alcance) y acquire_inactive_lead() (para aceptar o rechazar el reclamo real) — ninguna de las dos reimplementa el intervalo, así que no pueden divergir. Ver test/sql-parity/manifest.ts y leads/lib/lead-dormant-claim.sql-parity.test.ts.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Esta función decide UN booleano sobre una fila nombrada por id; es DEFINER porque ese lead puede estar fuera del alcance RLS del llamante.';


REVOKE ALL ON FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_lead_dormant"("p_lead_id" "uuid") TO "service_role";


-- check_lead_phone(): la rama fuera de alcance suma 'reclaimable'. Es
-- `created_by <> caller AND is_lead_dormant(...)` y no sólo is_lead_dormant():
-- si el llamante es el creador original pero perdió su acceso activo (p. ej.
-- se lo transfirieron y le revocaron la fila de lead_advisors),
-- can_access_lead() ya da false -- cae en esta rama -- pero
-- acquire_inactive_lead() lo va a rechazar igual por ser el creador. Sin este
-- chequeo, reclaimable mentiría en ese caso puntual. No hace falta repetir
-- "ya tiene acceso vigente": ya es false por construcción, es la condición
-- que mete al llamante en esta rama. El techo de 5/24h NO entra acá -- es
-- estado del llamante, no del lead -- y sigue viviendo sólo dentro de
-- acquire_inactive_lead(), que lo rechaza con su propio mensaje.
CREATE OR REPLACE FUNCTION "public"."check_lead_phone"("p_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller_p public.profiles;
  v_existing public.leads;
  v_creator  public.profiles;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;

  -- Mismos controles de permiso que create_lead
  select * into v_caller_p from public.profiles where id = auth.uid();
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  -- Normalización mínima (vacío -> inválido)
  if p_phone is null or btrim(p_phone) = '' then
    return jsonb_build_object('available', false, 'reason', 'empty');
  end if;

  -- ¿Existe un lead ACTIVO con ese teléfono principal? (misma regla que el índice único)
  select * into v_existing
  from public.leads
  where primary_phone = p_phone and deleted_at is null
  limit 1;

  if not found then
    return jsonb_build_object('available', true);
  end if;

  select * into v_creator from public.profiles where id = v_existing.created_by;

  -- ── Ocupado, y el lead está FUERA del alcance del llamante ────────────────
  -- Lo máximo defendible: que el teléfono ya está tomado, a quién pedírselo,
  -- y si el llamante podría reclamarlo por inactividad (mismo criterio que
  -- acquire_inactive_lead, vía is_lead_dormant()). Ni el id, ni el nombre, ni
  -- el tipo del lead.
  --
  -- Por qué el nombre del ASESOR sí se queda: `profiles` es SELECT USING(true),
  -- así que el nombre no es dato nuevo — cualquier autenticado ya lo lee. Lo
  -- que esta rama revela es la ASOCIACIÓN teléfono → asesor, y se acepta a
  -- cambio de que el flujo cierre: sin eso el asesor sabe que el número está
  -- tomado y no tiene a quién pedírselo. `reclaimable` amplía ese mismo trato:
  -- revela que el lead está inactivo, no cuál es.
  --
  -- Residuo aceptado y que no se puede quitar sin romper la función: confirmar
  -- que un teléfono está registrado. Es inseparable de prevenir duplicados.
  if not public.can_access_lead(v_existing.id) then
    return jsonb_build_object(
      'available',   false,
      'reason',      'duplicate',
      'is_mine',     false,
      'reclaimable', (
        v_existing.created_by <> v_caller_p.id
        and public.is_lead_dormant(v_existing.id)
      ),
      'creator',     jsonb_build_object('full_name', v_creator.full_name)
    );
  end if;

  -- ── Ocupado y el llamante ya tiene acceso (o es admin/owner) ──────────────
  -- Payload completo: nada de esto es dato que no pueda leer de `leads_safe`.
  return jsonb_build_object(
    'available', false,
    'reason', 'duplicate',
    'existing_lead', jsonb_build_object(
      'id',        v_existing.id,
      'full_name', v_existing.full_name,
      'type',      v_existing.type
    ),
    'creator', jsonb_build_object(
      'id',        v_creator.id,
      'full_name', v_creator.full_name
    ),
    'is_mine', true
  );
end; $$;


COMMENT ON FUNCTION "public"."check_lead_phone"("p_phone" "text") IS 'Responde si un telefono ya esta tomado por un lead activo, para que el formulario de alta no cree duplicados. Si esta fuera del alcance del llamante, suma reclaimable: si ese lead esta dormido (is_lead_dormant()) y el llamante no es su creador original, o sea si acquire_inactive_lead()/claim_lead_by_phone() aceptarian el reclamo hoy (sin contar el techo de 5/24h, que es estado del llamante, no del lead).

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Esta funcion cae del lado bueno porque decide UN permiso (¿puedo usar este telefono?) sobre una fila que el llamante nombro — el telefono lo escribio el. Es DEFINER porque tiene que mirar leads que la RLS del llamante le esconde; por eso mismo su payload esta acotado por can_access_lead(): para un lead fuera de alcance devuelve solo que el numero esta tomado, el nombre del asesor a cargo y si es reclamable, nunca el id, el nombre ni el tipo del lead. Residuo aceptado: confirma la EXISTENCIA de un registro con ese numero, que es exactamente el trabajo que justifica la funcion.';


-- acquire_inactive_lead(): la regla de los 3 meses pasa a vivir en
-- is_lead_dormant(). v_last_activity se sigue calculando acá -- lo necesitan
-- el mensaje de error, audit_logs.new_data y el cuerpo de la notificación --
-- pero ya no es la condición, es texto derivado de ella. Ningún otro
-- comportamiento cambia: mismos mensajes, mismo orden de checks, misma
-- auditoría, misma notificación.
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
  -- es lo mismo que "está dormido", y un lead recién creado no se toca. La
  -- condición en sí vive en is_lead_dormant() -- única fuente, compartida con
  -- check_lead_phone() -- v_last_activity acá es sólo para el mensaje/rastro.
  select max(happened_at) into v_last_activity
  from public.follow_ups
  where lead_id = p_lead_id and deleted_at is null;

  if not public.is_lead_dormant(p_lead_id) then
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


COMMENT ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") IS 'Le da acceso al llamante sobre un lead dormido (is_lead_dormant() -- sin seguimiento vigente en 3 meses, contados contra follow_ups y, si no hay ninguno, contra leads.created_at). Escribe lead_advisors con access_type=inactivity, deja rastro en audit_logs (lead_transferred + new_data.reason=inactivity) y notifica a todos los que lo tenian (creador + asesores vigentes). claim_lead_by_phone() resuelve un telefono a un id y delega el reclamo entero en esta funcion, sin reimplementar ninguna de sus reglas.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Cae del lado bueno: opera sobre UNA fila que el llamante nombro por id y no devuelve ningun conjunto. Es DEFINER porque tiene que escribir lead_advisors sobre un lead que la RLS del llamante todavia le esconde — ese es justamente el trabajo. Lo que NO puede hacer, y por eso los guardarrailes: pasar inadvertida (notifica y audita) ni correr en volumen (techo de 5 por asesor en 24 h). Un intento rechazado por el techo no deja rastro: el raise aborta la transaccion y con ella cualquier insert; el rastro son las 5 que si entraron.';


-- claim_lead_by_phone(): reclama un lead dormido por teléfono. Deliberadamente
-- NO recibe un lead_id del cliente -- resuelve el id ella misma, en el
-- momento del reclamo, dentro de la misma transacción que llama a
-- acquire_inactive_lead(). Así, si el teléfono cambió de dueño entre el
-- chequeo (check_lead_phone) y el reclamo, esta función siempre opera sobre
-- el lead que HOY tiene ese número -- nunca sobre el que tenía el número
-- cuando el asesor miró el formulario. Si ese lead no cumple alguna condición
-- de acquire_inactive_lead(), falla limpio con su mensaje; nunca adquiere un
-- lead distinto del que nombra p_phone en este instante.
CREATE OR REPLACE FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_lead_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  select id into v_lead_id
  from public.leads
  where primary_phone = p_phone and deleted_at is null
  limit 1;

  if v_lead_id is null then
    raise exception 'No existe un lead activo con ese teléfono';
  end if;

  perform public.acquire_inactive_lead(v_lead_id);
end;
$$;


ALTER FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") IS 'Reclama, por telefono, un lead dormido. Resuelve el id del lado del servidor -- nunca lo recibe del cliente -- y delega el resto (creador, acceso vigente, dormancia via is_lead_dormant(), techo de 5 por 24 h, auditoria, notificacion) en acquire_inactive_lead(), sin reimplementar ninguna de esas reglas. Si el telefono cambio de dueño entre el chequeo y el reclamo, resuelve al lead que HOY tiene ese telefono, asi que un reclamo nunca adquiere un lead distinto del que nombra p_phone en ese momento.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Esta funcion no devuelve nada; resuelve UN id a partir de un telefono que el llamante nombro y opera sobre esa unica fila via acquire_inactive_lead(). Es DEFINER porque debe poder ver leads fuera del alcance RLS del llamante para resolver el telefono.';


REVOKE ALL ON FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_lead_by_phone"("p_phone" "text") TO "service_role";
