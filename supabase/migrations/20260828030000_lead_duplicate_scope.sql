-- ═══════════════════════════════════════════════════════════════════════════
-- F1 (docs/buscador-global.md §11) — el flujo de duplicados deja de ser un
-- oráculo teléfono → identidad.
--
-- Antes: `check_lead_phone('+591 7…')` devolvía, de CUALQUIER lead activo, su
-- id, su nombre y su tipo, más el asesor a cargo — y encima avisaba con
-- `is_mine: false` que el llamante no tenía acceso, antes de dárselo igual.
-- `create_lead()` y `update_lead_phone()` son la MISMA puerta: su respuesta de
-- duplicado (armada por notify_duplicate_lead_attempt) traía el nombre del lead
-- ajeno más el teléfono y el email de su asesor. Acotar sólo la primera habría
-- sido teatro, por eso las dos van en la misma migración.
--
-- Regla de payload, para las tres: **no devolver nada que el llamante no
-- pudiera leer por su cuenta de `leads_safe`**. El corte es `can_access_lead()`,
-- que ya incluye el bypass de admin/owner: para ellos no cambia nada.
--
-- No se afloja ninguna RLS. No se agrega ningún GRANT.
-- ═══════════════════════════════════════════════════════════════════════════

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
  -- Lo máximo defendible: que el teléfono ya está tomado y a quién pedírselo.
  -- Ni el id, ni el nombre, ni el tipo del lead.
  --
  -- Por qué el nombre del ASESOR sí se queda: `profiles` es SELECT USING(true),
  -- así que el nombre no es dato nuevo — cualquier autenticado ya lo lee. Lo
  -- que esta rama revela es la ASOCIACIÓN teléfono → asesor, y se acepta a
  -- cambio de que el flujo cierre: sin eso el asesor sabe que el número está
  -- tomado y no tiene a quién pedírselo.
  --
  -- Residuo aceptado y que no se puede quitar sin romper la función: confirmar
  -- que un teléfono está registrado. Es inseparable de prevenir duplicados.
  if not public.can_access_lead(v_existing.id) then
    return jsonb_build_object(
      'available', false,
      'reason',    'duplicate',
      'is_mine',   false,
      'creator',   jsonb_build_object('full_name', v_creator.full_name)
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


ALTER FUNCTION "public"."check_lead_phone"("p_phone" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."check_lead_phone"("p_phone" "text") IS
'Responde si un telefono ya esta tomado por un lead activo, para que el formulario de alta no cree duplicados.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Esta funcion cae del lado bueno porque decide UN permiso (¿puedo usar este telefono?) sobre una fila que el llamante nombro — el telefono lo escribio el. Es DEFINER porque tiene que mirar leads que la RLS del llamante le esconde; por eso mismo su payload esta acotado por can_access_lead(): para un lead fuera de alcance devuelve solo que el numero esta tomado y el nombre del asesor a cargo, nunca el id, el nombre ni el tipo del lead. Residuo aceptado: confirma la EXISTENCIA de un registro con ese numero, que es exactamente el trabajo que justifica la funcion.';


-- ═══════════════════════════════════════════════════════════════════════════
-- notify_duplicate_lead_attempt(): mismo corte, evaluado con p_caller.
--
-- Esta funcion recibe el llamante por parametro (no por auth.uid()) a
-- proposito — ver su COMMENT y 20260806240000: por eso no tiene EXECUTE para
-- authenticated. El corte de alcance se calcula con p_caller por coherencia
-- con ese contrato, replicando can_access_lead() + created_by.
--
-- La NOTIFICACIÓN al creador original no cambia: va al dueño del lead, que ya
-- ve todo lo que dice. Lo que se acota es el VALOR DE RETORNO, que es lo que
-- llega al llamante como respuesta de create_lead()/update_lead_phone().
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_existing  public.leads;
  v_creator   public.profiles;
  v_caller_p  public.profiles;
  v_is_mine   boolean;
begin
  select * into v_existing from public.leads   where id = p_existing_lead_id;
  select * into v_creator  from public.profiles where id = v_existing.created_by;
  select * into v_caller_p from public.profiles where id = p_caller;

  -- Mismo predicado que can_access_lead(), pero anclado en p_caller en vez de
  -- auth.uid(). Se suma created_by como defensa en profundidad (el trigger
  -- trg_create_lead_owner_advisor ya le crea la fila al creador).
  v_is_mine :=
    v_existing.created_by = p_caller
    or coalesce(v_caller_p.role, 'advisor'::public.user_role) in ('admin', 'owner')
    or exists (
      select 1 from public.lead_advisors
      where lead_id = p_existing_lead_id and advisor_id = p_caller and revoked_at is null
    );

  -- Notificar al creador original (no a uno mismo) con anti-spam de 30 min
  if v_existing.created_by is distinct from p_caller then
    if not exists (
      select 1 from public.notifications
      where recipient_id = v_existing.created_by
        and ref_table    = 'leads'
        and ref_id       = v_existing.id
        and type         = 'general'
        and created_at   > now() - interval '30 minutes'
    ) then
      insert into public.notifications
        (recipient_id, type, title, body, ref_table, ref_id)
      values (
        v_existing.created_by,
        'general',
        'Alguien intentó registrar tu lead',
        coalesce(v_caller_p.full_name, 'Un asesor')
          || ' intentó registrar un lead con el teléfono de "'
          || v_existing.full_name || '", que ya está a tu nombre.',
        'leads',
        v_existing.id
      );
    end if;
  end if;

  -- ── Respuesta al llamante, acotada por alcance ────────────────────────────
  if not v_is_mine then
    return jsonb_build_object(
      'success', false,
      'error',   'duplicate_lead',
      'message',
        'Este teléfono ya está registrado por otro asesor'
        || case when v_creator.full_name is not null
                then ' (' || v_creator.full_name || ')' else '' end
        || '. Pedile acceso a ese lead.',
      'creator', jsonb_build_object('full_name', v_creator.full_name)
    );
  end if;

  return jsonb_build_object(
    'success', false,
    'error',   'duplicate_lead',
    'message',
      'Este teléfono ya pertenece al lead "' || v_existing.full_name
      || '", registrado por ' || coalesce(v_creator.full_name, 'otro asesor')
      || case
           when v_creator.phone is not null then ' (tel. ' || v_creator.phone || ')'
           when v_creator.email is not null then ' (' || v_creator.email || ')'
           else ''
         end || '.',
    'existing_lead', jsonb_build_object(
      'id',        v_existing.id,
      'full_name', v_existing.full_name,
      'type',      v_existing.type
    ),
    'creator', jsonb_build_object(
      'id',        v_creator.id,
      'full_name', v_creator.full_name,
      'phone',     v_creator.phone,
      'email',     v_creator.email
    )
  );
end;
$$;


ALTER FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") IS
'Ayudante INTERNO de create_lead() y update_lead_phone(): arma el payload de lead duplicado y notifica al creador original. Recibe el llamante por parametro (p_caller), no por auth.uid(), asi que invocarla directo permite firmar la notificacion con la identidad de un tercero. Sin EXECUTE para authenticated desde 20260806240000; sus dos llamantes son SECURITY DEFINER de postgres y no lo necesitan. NO concederle EXECUTE a un rol de aplicacion.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Cae del lado bueno: opera sobre UNA fila nombrada por id (p_existing_lead_id) y devuelve un solo objeto. Desde 20260828030000 ese objeto esta acotado por alcance (mismo predicado que can_access_lead, anclado en p_caller): si el llamante no tiene acceso al lead en conflicto, la respuesta dice solo que el telefono esta tomado y por quien — sin el nombre del lead y sin el phone/email del asesor. La notificacion al creador original no cambia: va al dueño, que ya ve todo eso.';
