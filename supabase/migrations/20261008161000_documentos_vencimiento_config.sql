-- Paso 5 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §4.1 C4
-- y C5, §4.3, §4.4 y §14; docs/DECISIONES.md, 2026-10-08), segunda de dos: QUÉ DOCUMENTOS VENCEN,
-- AVISOS Y PEDIR LA RENOVACIÓN. Es el último paso de la serie.
--
-- Las decisiones del dueño que mandan:
--   · D6: un documento vencido cuenta como si faltara (eso es el paso 4, 20261008150000, y esta
--     migración NO lo toca: ni change_vehicle_state ni las cuentas de documentos). «Bloqueante» es el
--     interruptor que ya tiene cada requisito: no hay interruptor por tipo.
--   · D7: «Pedir la renovación» le llega a UNA persona del equipo que elige quien pide, con aviso en la
--     campanita y una nota en el bloc del vehículo (la Bitácora). Sin tareas de agenda ni contactos
--     externos.
--   · Por defecto (§8): D8 —tres avisos por vehículo y destinatario: al entrar en la ventana, el día que
--     vence y el día siguiente; sólo vehículos en una fase no final—, D9 —vale todo el día D en La Paz—
--     y D10 —para aprobar un documento de un tipo que vence hace falta la fecha; los aprobados sin fecha
--     de antes siguen contando—.
--
-- Qué deja:
--   1. document_types: expiry_mode ('renew' | 'request'; NULL = «no vence»), default_validity_days
--      (> 0: la vigencia que se sugiere al subir, desde la emisión o desde hoy en La Paz) y
--      expiry_warn_days (>= 0: cuántos días antes avisar; NULL = sólo el día que vence). Sin
--      expiry_mode no hay días (CHECK).
--   2. set_document_type_expiry(...): la única escritura de esas tres columnas desde la pantalla. Gate
--      logistics.catalog.write (42501), PT409 si updated_at ya no es el que la pantalla leyó,
--      idempotente (sin cambio no escribe ni audita) y auditada como document_type_updated.
--   3. trg_vehicle_documents_expiry_required (C5): aprobar —o insertar ya aprobado— un documento de un
--      tipo que vence sin expires_on se rechaza con «Cargá la fecha de vencimiento antes de aprobar»
--      (23514). Sólo mira aprobaciones NUEVAS: los aprobados sin fecha de antes siguen contando.
--   4. notify_document_expiry() y su job de pg_cron logistics-document-expiry (12:50 UTC, después del de
--      tributos de las 12:40): por vehículo vivo en una fase no final y tipo que vence, la MAYOR
--      expires_on entre sus aprobados vivos; avisa al entrar en la ventana, el día que vence y el día
--      siguiente, a quien tiene logistics.document.write y logistics.section.read y ve la logística del
--      vehículo, y en los tipos 'request' también a quien registró el vehículo. Una notificación por
--      vehículo y destinatario con la lista de tipos. Fechas en La Paz, nunca current_date.
--   5. request_vehicle_document_renewal(...): «Pedir la renovación» de un tipo 'request' a una persona
--      que ve la logística del vehículo (si no, 22023): la notificación document_renewal_requested y una
--      nota en vehicle_notes, con autor quien pide. Sin tabla nueva.
--   6. vehicle_document_renewal_recipients(vehículo): a quién se le puede pedir —el mismo alcance que la
--      RPC (_document_renewal_recipient_ok)—, con quien registró el vehículo primero.
--
-- ESTA MIGRACIÓN NO PROGRAMA AVISOS SOBRE NADA NI CAMBIA EL COMPORTAMIENTO DE NINGÚN DOCUMENTO: las
-- tres columnas nacen NULL, así que ningún tipo vence al aplicarla. El job corre todos los días y no
-- encuentra nada que avisar hasta que el dueño marque un tipo como «vence» en /configuracion/flujos. El
-- trigger de C5 tampoco frena nada hasta entonces.
--
-- Sin tabla, política, clave de permiso ni GRANT de columna nuevos (tres columnas, un trigger y
-- funciones): rbac-smoke --check no cambia.
--
-- DEPENDE de 20261008100000 (S1: vehicle_notes), 20261008150000 (paso 4: vehicle_documents.expires_on)
-- y 20261008160000 (los dos valores nuevos de notification_type), aplicadas ANTES que ésta. Sin ellas, el
-- DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: tipos y documentos vivos,
-- que las columnas nuevas todavía no existan (columnas_existen = false) y que las tres dependencias
-- estén (s1, paso_4 y enum_nuevo = true).
--
--   SELECT (SELECT count(*) FROM public.document_types)                               AS tipos,
--          (SELECT count(*) FROM public.vehicle_documents WHERE deleted_at IS NULL)   AS documentos_vivos,
--          EXISTS (SELECT 1 FROM information_schema.columns
--                   WHERE table_schema = 'public' AND table_name = 'document_types'
--                     AND column_name IN ('expiry_mode', 'default_validity_days', 'expiry_warn_days'))
--                                                                                     AS columnas_existen,
--          to_regclass('public.vehicle_notes') IS NOT NULL                           AS s1,
--          EXISTS (SELECT 1 FROM information_schema.columns
--                   WHERE table_schema = 'public' AND table_name = 'vehicle_documents'
--                     AND column_name = 'expires_on')                                 AS paso_4,
--          (SELECT count(*) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
--            WHERE t.typname = 'notification_type'
--              AND e.enumlabel IN ('document_expiring', 'document_renewal_requested')) = 2
--                                                                                     AS enum_nuevo;
--
-- Y DESPUÉS: ningún tipo vence (0) y el job está programado (true).
--
--   SELECT (SELECT count(*) FROM public.document_types WHERE expiry_mode IS NOT NULL) AS tipos_que_vencen,
--          EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'logistics-document-expiry') AS job_programado;

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.vehicle_notes') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008100000_vehicle_notes.sql (S1, el bloc de notas): va antes que ésta.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'vehicle_documents'
                    AND column_name = 'expires_on') THEN
    RAISE EXCEPTION 'Falta 20261008150000_documentos_vencidos.sql (paso 4, vehicle_documents.expires_on): va antes que ésta.';
  END IF;
  IF (SELECT count(*) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'notification_type'
         AND e.enumlabel IN ('document_expiring', 'document_renewal_requested')) <> 2 THEN
    RAISE EXCEPTION 'Falta 20261008160000_notification_type_vencimientos.sql (los dos tipos de notificación): va antes que ésta.';
  END IF;
END
$$;

-- ── 1. Qué vence: tres columnas en document_types (C4) ───────────────────────────────────────
ALTER TABLE public.document_types
  ADD COLUMN expiry_mode text,
  ADD COLUMN default_validity_days integer,
  ADD COLUMN expiry_warn_days integer,
  ADD CONSTRAINT document_types_expiry_mode_check CHECK (expiry_mode IN ('renew', 'request')),
  ADD CONSTRAINT document_types_default_validity_days_check CHECK (default_validity_days > 0),
  ADD CONSTRAINT document_types_expiry_warn_days_check CHECK (expiry_warn_days >= 0),
  ADD CONSTRAINT document_types_expiry_days_need_mode_check
    CHECK (expiry_mode IS NOT NULL OR (default_validity_days IS NULL AND expiry_warn_days IS NULL));

COMMENT ON COLUMN public.document_types.expiry_mode IS 'Paso 5 de chapería, llegadas y vencimientos (docs/DECISIONES.md 2026-10-08): si el tipo vence y qué se hace cuando vence. NULL = no vence (lo de siempre). ''renew'' = «Renovar»: el equipo sube uno nuevo. ''request'' = «Pedir la renovación»: hay que avisarle a alguien (request_vehicle_document_renewal). Con un valor, aprobar un documento del tipo exige expires_on (trg_vehicle_documents_expiry_required) y notify_document_expiry avisa. Que un vencido no cuente para pasar de fase NO depende de esta columna: es la regla del paso 4, sobre expires_on. Se escribe con set_document_type_expiry.';
COMMENT ON COLUMN public.document_types.default_validity_days IS 'Paso 5: la vigencia sugerida, en días. La pantalla prellena «Vence el» con la emisión (o hoy en La Paz, sin emisión) más estos días. NULL = la fecha se carga a mano. Sólo con expiry_mode.';
COMMENT ON COLUMN public.document_types.expiry_warn_days IS 'Paso 5: cuántos días antes del vencimiento avisa notify_document_expiry (y desde cuándo la pantalla dice «Vence en N d»). NULL o 0 = sólo el día que vence. Sólo con expiry_mode.';

-- ── 2. set_document_type_expiry ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer DEFAULT NULL::integer, p_warn_days integer DEFAULT NULL::integer, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_old  public.document_types;
  v_mode text := nullif(btrim(coalesce(p_mode, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.' using errcode = '42501';
  end if;
  if v_mode is not null and v_mode not in ('renew', 'request') then
    raise exception 'El modo de vencimiento «%» no existe.', v_mode using errcode = '22023';
  end if;
  if v_mode is null and (p_validity_days is not null or p_warn_days is not null) then
    raise exception 'Un tipo que no vence no lleva vigencia ni días de aviso.' using errcode = '22023';
  end if;
  if p_validity_days is not null and p_validity_days <= 0 then
    raise exception 'La vigencia sugerida tiene que ser de al menos un día.' using errcode = '23514';
  end if;
  if p_warn_days is not null and p_warn_days < 0 then
    raise exception 'Los días de aviso no pueden ser negativos.' using errcode = '23514';
  end if;

  select * into v_old from public.document_types where id = p_id for update;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id using errcode = '23503';
  end if;

  -- PT409 (no 40001): un updated_at viejo no se resuelve reintentando.
  if p_expected_updated_at is not null and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception 'Este tipo de documento cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la pantalla para ver cómo quedó.'
      using errcode = 'PT409';
  end if;

  if v_old.expiry_mode is not distinct from v_mode
     and v_old.default_validity_days is not distinct from p_validity_days
     and v_old.expiry_warn_days is not distinct from p_warn_days then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  update public.document_types
     set expiry_mode = v_mode,
         default_validity_days = p_validity_days,
         expiry_warn_days = p_warn_days,
         updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'document_types', p_id,
     jsonb_build_object('name', v_old.name,
                        'expiry_mode', v_old.expiry_mode,
                        'default_validity_days', v_old.default_validity_days,
                        'expiry_warn_days', v_old.expiry_warn_days),
     jsonb_build_object('name', v_old.name,
                        'expiry_mode', v_mode,
                        'default_validity_days', p_validity_days,
                        'expiry_warn_days', p_warn_days));
end;
$$;

ALTER FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) OWNER TO postgres;

COMMENT ON FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) IS 'Paso 5 de chapería, llegadas y vencimientos (docs/DECISIONES.md 2026-10-08): si un tipo de documento vence (p_mode: ''renew'' | ''request''; vacío o NULL = no vence), su vigencia sugerida (días, > 0) y con cuántos días de aviso (>= 0; NULL = sólo el día que vence). 42501 sin logistics.catalog.write; 22023 por un modo que no existe o por días sin modo; 23514 por días fuera de rango; 23503 si el tipo no existe; PT409 si p_expected_updated_at (el updated_at que la pantalla leyó) ya no es el de la fila. Sin cambio no escribe ni audita; con cambio audita document_type_updated con antes y después. No mueve a nadie ni rechaza nada: lo que un vencido frena es la regla del paso 4.';

REVOKE ALL ON FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) FROM anon;
GRANT ALL ON FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone) TO service_role;

-- ── 3. La fecha es obligatoria al aprobar un tipo que vence (C5) ──────────────────────────────
-- En la base, porque aprobar es un UPDATE directo desde el cliente. INVOKER: sólo lee el tipo, que lee
-- cualquier autenticado. También el INSERT ya aprobado: hoy ningún camino de la app lo hace (todos
-- suben 'uploaded'), y así la API directa no tiene una puerta lateral.
CREATE FUNCTION public.enforce_vehicle_document_expiry_on_approve() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.status = 'approved'
     and (tg_op = 'INSERT' or old.status is distinct from 'approved')
     and new.expires_on is null
     and exists (select 1 from public.document_types dt
                  where dt.id = new.document_type_id
                    and dt.expiry_mode is not null) then
    raise exception 'Cargá la fecha de vencimiento antes de aprobar.' using errcode = '23514';
  end if;
  return new;
end;
$$;

ALTER FUNCTION public.enforce_vehicle_document_expiry_on_approve() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_document_expiry_on_approve() IS 'Paso 5 (C5, D10; docs/DECISIONES.md 2026-10-08): BEFORE INSERT OR UPDATE OF status de vehicle_documents. Aprobar (pasar a approved desde otro estado, o insertar ya aprobado) un documento de un tipo con expiry_mode sin expires_on se rechaza con «Cargá la fecha de vencimiento antes de aprobar» (23514). Sólo mira aprobaciones NUEVAS: un aprobado sin fecha de antes de que el tipo pasara a vencer sigue contando (la pantalla lo marca «Vencimiento sin cargar»). SECURITY INVOKER.';

REVOKE ALL ON FUNCTION public.enforce_vehicle_document_expiry_on_approve() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_vehicle_document_expiry_on_approve() FROM anon;
GRANT ALL ON FUNCTION public.enforce_vehicle_document_expiry_on_approve() TO service_role;

CREATE TRIGGER trg_vehicle_documents_expiry_required
  BEFORE INSERT OR UPDATE OF status ON public.vehicle_documents
  FOR EACH ROW EXECUTE FUNCTION public.enforce_vehicle_document_expiry_on_approve();

-- ── 4. Avisos: notify_document_expiry y su job ────────────────────────────────────────────────
CREATE FUNCTION public.notify_document_expiry() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  -- D9: el día es el de La Paz. current_date es UTC: a las 20:00 de Bolivia ya es mañana.
  v_today  date := (now() at time zone 'America/La_Paz')::date;
  v_row    record;
  v_item   record;
  v_parts  text[];
  v_worst  int;
  v_count  int;
  v_title  text;
begin
  for v_row in
    with expiring as (
      -- Por vehículo vivo en una fase NO final (D8) y por tipo que vence: la MAYOR fecha entre sus
      -- aprobados vivos. Renovar (un aprobado nuevo con fecha más lejana) corre esa fecha y los avisos
      -- se cortan solos. Un aprobado sin fecha no tiene cuándo vencer: no suma.
      select v.id as vehicle_id, v.name as vehicle_name, v.created_by,
             dt.id as type_id, dt.name as type_name, dt.expiry_mode,
             coalesce(dt.expiry_warn_days, 0) as warn_days,
             max(vd.expires_on) as expires_on
        from public.vehicles v
        join public.vehicle_states s on s.id = v.current_state_id and not s.is_final
        join public.vehicle_documents vd
          on vd.vehicle_id = v.id and vd.deleted_at is null and vd.status = 'approved'
        join public.document_types dt
          on dt.id = vd.document_type_id and dt.expiry_mode is not null
       where v.deleted_at is null
       group by v.id, v.name, v.created_by, dt.id, dt.name, dt.expiry_mode, dt.expiry_warn_days
    ),
    staged as (
      -- Tres etapas (D8): 'window' mientras falten entre 1 y warn_days días (avisa una vez, al entrar
      -- o al primer día que la encuentre adentro), 'today' el día que vence y 'after' el día siguiente.
      -- stage_start = desde qué día una notificación ya cubre esa etapa.
      select e.*,
             case when e.expires_on = v_today - 1 then 3
                  when e.expires_on = v_today then 2
                  else 1 end as stage,
             case when e.expires_on = v_today - 1 then e.expires_on + 1
                  when e.expires_on = v_today then e.expires_on
                  else e.expires_on - e.warn_days end as stage_start
        from expiring e
       where e.expires_on between v_today - 1 and v_today + e.warn_days
    ),
    targets as (
      -- A quién: quien trabaja los documentos de ese vehículo —la clave de documentos, la de la
      -- sección y la logística del vehículo a su alcance (el criterio del aviso de tributos)—, activo
      -- y no bloqueado. En los tipos 'request', además, quien registró el vehículo.
      select st.vehicle_id, st.vehicle_name, st.type_name, st.expires_on, st.stage, st.stage_start,
             p.id as recipient_id
        from staged st
        join public.profiles p on p.is_active and not p.is_blocked
       where public._user_has_permission(p.id, 'logistics.document.write')
         and public._user_has_permission(p.id, 'logistics.section.read')
         and public._user_can_access_vehicle_logistics(p.id, st.vehicle_id)
      union
      select st.vehicle_id, st.vehicle_name, st.type_name, st.expires_on, st.stage, st.stage_start,
             p.id
        from staged st
        join public.profiles p on p.id = st.created_by and p.is_active and not p.is_blocked
       where st.expiry_mode = 'request'
    ),
    due as (
      -- Una etapa ya avisada no se repite: hay una notificación a esa persona por ese vehículo, desde
      -- el comienzo de la etapa, que nombra el tipo entre comillas angulares.
      select t.*
        from targets t
       where not exists (
         select 1 from public.notifications n
          where n.recipient_id = t.recipient_id
            and n.type = 'document_expiring'
            and n.ref_id = t.vehicle_id
            and (n.created_at at time zone 'America/La_Paz')::date >= t.stage_start
            and position('«' || t.type_name || '»' in coalesce(n.body, '')) > 0)
    )
    select d.vehicle_id, d.vehicle_name, d.recipient_id,
           jsonb_agg(jsonb_build_object('name', d.type_name, 'expires_on', d.expires_on, 'stage', d.stage)
                     order by d.expires_on, d.type_name) as items
      from due d
     group by d.vehicle_id, d.vehicle_name, d.recipient_id
  loop
    -- Anti-spam: a lo sumo un aviso por persona y vehículo por día de La Paz. No es la ventana móvil de
    -- 24 h del aviso de tributos: el job corre cada 24 h casi exactas, y con esa ventana el aviso del
    -- día que vence o el del día siguiente —que caen en días seguidos— se perdía cada vez que el job
    -- arrancaba unos milisegundos antes que la víspera.
    if exists (
      select 1 from public.notifications n
       where n.recipient_id = v_row.recipient_id
         and n.type = 'document_expiring'
         and n.ref_id = v_row.vehicle_id
         and (n.created_at at time zone 'America/La_Paz')::date = v_today
    ) then
      continue;
    end if;

    v_parts := array[]::text[];
    v_worst := 0;
    v_count := 0;
    for v_item in
      select x.name, x.expires_on, x.stage
        from jsonb_to_recordset(v_row.items) as x(name text, expires_on date, stage int)
    loop
      v_count := v_count + 1;
      v_worst := greatest(v_worst, v_item.stage);
      v_parts := v_parts || ('«' || v_item.name || '» ' ||
        case v_item.stage
          when 3 then 'venció ayer (' || to_char(v_item.expires_on, 'DD/MM/YYYY') || ')'
          when 2 then 'vence hoy (' || to_char(v_item.expires_on, 'DD/MM/YYYY') || ')'
          else 'vence el ' || to_char(v_item.expires_on, 'DD/MM/YYYY') || ' (en ' ||
               (v_item.expires_on - v_today) ||
               case when v_item.expires_on - v_today = 1 then ' día)' else ' días)' end
        end);
    end loop;

    v_title := case v_worst
      when 3 then case when v_count = 1 then 'Documento vencido' else 'Documentos vencidos o por vencer' end
      when 2 then case when v_count = 1 then 'Un documento vence hoy' else 'Documentos que vencen hoy o pronto' end
      else case when v_count = 1 then 'Documento por vencer' else 'Documentos por vencer' end
    end;

    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_row.recipient_id, 'document_expiring', v_title,
      'El vehículo "' || v_row.vehicle_name || '": ' || array_to_string(v_parts, '; ') || '.',
      'vehicles', v_row.vehicle_id
    );
  end loop;
end;
$$;

ALTER FUNCTION public.notify_document_expiry() OWNER TO postgres;

COMMENT ON FUNCTION public.notify_document_expiry() IS 'Trabajo de pg_cron (logistics-document-expiry, diario a las 12:50 UTC, username=postgres). Paso 5 de chapería, llegadas y vencimientos (docs/DECISIONES.md 2026-10-08). Fan-out sobre toda la base: por cada vehículo vivo en una fase no final y cada tipo de documento que vence (document_types.expiry_mode), la MAYOR expires_on entre sus aprobados vivos del tipo. Avisa tres veces y no a diario (D8): al entrar en la ventana de expiry_warn_days (NULL o 0 = sin esa etapa), el día que vence y el día siguiente; después calla. Renovar corre la mayor fecha y los avisos se cortan solos. Destinatarios: activos y no bloqueados con logistics.document.write y logistics.section.read que ven la logística del vehículo (_user_has_permission, _user_can_access_vehicle_logistics); en los tipos ''request'', además quien registró el vehículo. Una notificación document_expiring por vehículo y destinatario con la lista de tipos (ref_table vehicles). Una etapa ya avisada no se repite, y a lo sumo un aviso por persona y vehículo por día de La Paz. Fechas en La Paz, nunca current_date. Sin EXECUTE para authenticated. NO concederle EXECUTE a un rol de aplicacion.';

REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM anon;
REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM authenticated;
GRANT ALL ON FUNCTION public.notify_document_expiry() TO service_role;

-- cron.schedule es un upsert por nombre: aplicarla dos veces no duplica el job. 12:50 UTC = 08:50 en La
-- Paz, después del de tributos (12:40).
SELECT cron.schedule('logistics-document-expiry', '50 12 * * *', $$SELECT public.notify_document_expiry();$$);

-- ── 5. Pedir la renovación ────────────────────────────────────────────────────────────────────
-- A quién se le puede pedir: una persona activa y no bloqueada que ve la logística del vehículo. La
-- usan la RPC y el lector de la pantalla: el mismo alcance en los dos.
CREATE FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.profiles p
                  where p.id = p_user_id and p.is_active and not p.is_blocked)
     and public._user_can_access_vehicle_logistics(p_user_id, p_vehicle_id);
$$;

ALTER FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) IS 'Paso 5 (D7): ¿se le puede pedir a esta persona la renovación de un documento de este vehículo? Activa, no bloqueada y con la logística del vehículo a su alcance (_user_can_access_vehicle_logistics). La única definición: la usan request_vehicle_document_renewal y vehicle_document_renewal_recipients. Interna (sin EXECUTE para authenticated ni anon).';

REVOKE ALL ON FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) FROM anon;
REVOKE ALL ON FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid) TO service_role;

CREATE FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) RETURNS TABLE(id uuid, full_name text, is_vehicle_creator boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'No tenés permiso para pedir la renovación de un documento.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vehicles v where v.id = p_vehicle_id and v.deleted_at is null)
     or not public.can_access_vehicle_logistics(p_vehicle_id) then
    raise exception 'El vehículo no existe o no está a tu alcance.' using errcode = '42501';
  end if;

  return query
    select p.id, p.full_name, (p.id = v.created_by) as is_vehicle_creator
      from public.profiles p
      join public.vehicles v on v.id = p_vehicle_id
     where p.id is distinct from auth.uid()
       and public._document_renewal_recipient_ok(p.id, p_vehicle_id)
     order by (p.id = v.created_by) desc, p.full_name;
end;
$$;

ALTER FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) IS 'Paso 5 (D7): a quién se le puede pedir la renovación de un documento de este vehículo —el mismo alcance que request_vehicle_document_renewal (_document_renewal_recipient_ok)—, sin quien pregunta, con quien registró el vehículo primero (is_vehicle_creator: la opción por defecto, el destinatario de notify_vehicle_state_change). Gate: logistics.document.write y la logística del vehículo vivo a su alcance (42501). DEFINER: lee perfiles y claves de otros.';

REVOKE ALL ON FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_document_renewal_recipients(p_vehicle_id uuid) TO service_role;

CREATE FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_vehicle   public.vehicles;
  v_type      public.document_types;
  v_recipient text;
  v_requester text;
  v_expires   date;
  v_today     date := (now() at time zone 'America/La_Paz')::date;
  v_note      text := nullif(btrim(coalesce(p_note, ''), E' \t\r\n'), '');
  v_when      text := '';
  v_when_full text := '';
  v_note_body text;
  v_note_id   uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'No tenés permiso para pedir la renovación de un documento.' using errcode = '42501';
  end if;
  select * into v_vehicle from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found or not public.can_access_vehicle_logistics(p_vehicle_id) then
    raise exception 'El vehículo no existe o no está a tu alcance.' using errcode = '42501';
  end if;

  select * into v_type from public.document_types where id = p_document_type_id;
  if not found or v_type.expiry_mode is distinct from 'request' then
    raise exception 'Ese tipo de documento no se renueva pidiéndolo: en el catálogo tiene que estar marcado «Pedir la renovación».'
      using errcode = '22023';
  end if;
  if p_recipient_id is null or not public._document_renewal_recipient_ok(p_recipient_id, p_vehicle_id) then
    raise exception 'Esa persona no ve la logística de este vehículo: elegí a alguien del equipo que lo vea.'
      using errcode = '22023';
  end if;

  select full_name into v_recipient from public.profiles where id = p_recipient_id;
  select full_name into v_requester from public.profiles where id = auth.uid();

  -- La fecha que se renueva: la mayor entre los aprobados vivos del tipo (la que lee el aviso).
  select max(vd.expires_on) into v_expires
    from public.vehicle_documents vd
   where vd.vehicle_id = p_vehicle_id and vd.document_type_id = p_document_type_id
     and vd.status = 'approved' and vd.deleted_at is null;
  if v_expires is not null then
    v_when := case when v_expires < v_today then ' (venció el ' else ' (vence el ' end
              || to_char(v_expires, 'DD/MM') || ')';
    v_when_full := case when v_expires < v_today then ' (venció el ' else ' (vence el ' end
                   || to_char(v_expires, 'DD/MM/YYYY') || ')';
  end if;

  -- La nota del bloc: «Pedí la renovación de «Seguro» (vence el 12/11) a Juan: <nota>». El tope de
  -- vehicle_notes (2000) es para el texto entero; se rechaza antes de escribir nada.
  v_note_body := 'Pedí la renovación de «' || v_type.name || '»' || v_when || ' a '
                 || coalesce(v_recipient, 'alguien del equipo') || coalesce(': ' || v_note, '');
  if char_length(v_note_body) > 2000 then
    raise exception 'La nota es demasiado larga: el pedido entero, con el documento y la persona, admite hasta 2000 caracteres.'
      using errcode = '23514';
  end if;

  -- Dos pedidos iguales seguidos (misma persona, vehículo y tipo en 24 h) no duplican nada: ni la
  -- notificación ni la nota.
  if exists (
    select 1 from public.notifications n
     where n.recipient_id = p_recipient_id
       and n.type = 'document_renewal_requested'
       and n.ref_id = p_vehicle_id
       and n.created_at > now() - interval '24 hours'
       and position('«' || v_type.name || '»' in coalesce(n.body, '')) > 0
  ) then
    return jsonb_build_object('notified', false, 'note_id', null);
  end if;

  -- El autor lo pone trg_vehicle_notes_stamp con auth.uid(): dentro de esta DEFINER sigue siendo
  -- quien pide (la sesión no cambia, sólo el rol).
  insert into public.vehicle_notes (vehicle_id, body)
  values (p_vehicle_id, v_note_body)
  returning id into v_note_id;

  insert into public.notifications
    (recipient_id, type, title, body, ref_table, ref_id)
  values (
    p_recipient_id, 'document_renewal_requested', 'Te pidieron renovar un documento',
    coalesce(v_requester, 'Alguien del equipo') || ' te pidió la renovación de «' || v_type.name || '»'
      || v_when_full || ' del vehículo "' || v_vehicle.name || '"'
      || coalesce(': ' || v_note, '.'),
    'vehicles', p_vehicle_id
  );

  return jsonb_build_object('notified', true, 'note_id', v_note_id);
end;
$$;

ALTER FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) OWNER TO postgres;

COMMENT ON FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) IS 'Paso 5 (D7; docs/DECISIONES.md 2026-10-08): «Pedir la renovación» de un documento de un tipo ''request'' a una persona del equipo. Gate: logistics.document.write y la logística del vehículo vivo a su alcance (42501). 22023 si el tipo no vence en modo ''request'' o si el destinatario no la ve (_document_renewal_recipient_ok, el mismo alcance que vehicle_document_renewal_recipients). Inserta una notificación document_renewal_requested (ref_table vehicles) y una nota en vehicle_notes —«Pedí la renovación de «Seguro» (vence el 12/11) a Juan: <nota>»— con autor quien pide (trg_vehicle_notes_stamp, auth.uid()); 23514 si el texto entero pasa de 2000. Dos pedidos iguales en 24 h (persona, vehículo y tipo) no duplican nada: devuelve notified = false. Devuelve {notified, note_id}. Sin tareas de agenda ni tabla nueva.';

REVOKE ALL ON FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) FROM anon;
GRANT ALL ON FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text) TO service_role;

COMMIT;
