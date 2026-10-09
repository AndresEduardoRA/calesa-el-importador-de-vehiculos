-- Después de la serie «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md
-- §4.3 y §13; docs/DECISIONES.md, 2026-10-08): EL AVISO DE VENCIMIENTO NO SE DISPARA SI UN APROBADO SIN
-- FECHA CUBRE EL TIPO.
--
-- El problema. notify_document_expiry (paso 5, 20261008161000) agrupa por vehículo y tipo que vence y toma
-- la MAYOR expires_on entre los aprobados vivos; un aprobado sin fecha «no sumaba». Pero para la regla de
-- cumplimiento del paso 4 un aprobado sin fecha NUNCA venció: cuenta siempre. Un vehículo con un
-- documento viejo aprobado sin fecha (los de antes del cambio, «Vencimiento sin cargar») y otro aprobado
-- con fecha próxima a vencer recibía el aviso «vence el…» aunque el tipo seguía cubierto por el documento
-- sin fecha: un aviso falso.
--
-- El arreglo. UNA cláusula nueva en el CTE `expiring`: `HAVING bool_and(vd.expires_on IS NOT NULL)`. Si el
-- vehículo tiene, para ese tipo, algún aprobado vivo sin fecha, el tipo está cubierto y no genera aviso en
-- ninguna etapa. Todo lo demás del aviso queda idéntico: las etapas window/today/after, el anti-spam por
-- día de La Paz, los destinatarios, el texto, un aviso por persona y vehículo, la fase final, la papelera
-- y el corte al renovar. El único cambio de código es esa cláusula; el comentario del CTE, que decía «no
-- suma», se reescribe para decir lo que ahora pasa. aviso-vencimientos-sin-fecha.sql-parity.test.ts
-- fija el diff contra el cuerpo de 20261008161000, línea por línea.
--
-- Qué no cambia: el job de pg_cron logistics-document-expiry NO se reprograma (cron.schedule no se toca);
-- la firma, SECURITY DEFINER, search_path y los REVOKE/GRANT son los de siempre (se repiten porque la red
-- de anon mira cada migración). NO cambia el comportamiento de ningún documento ni de ninguna fase: sólo
-- deja de mandar un aviso que no correspondía. Sin tabla, política, clave de permiso ni GRANT de columna
-- nuevos: rbac-smoke --check no cambia.
--
-- DEPENDE de 20261008161000 (la función que reemplaza) y de 20261008190000 (la anterior del orden de
-- aplicación manual: esta migración va al FINAL), aplicadas ANTES que ésta. Sin ellas, el DO de abajo
-- aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: que la función esté y siga
-- con la regla vieja (sin_having = true) y que la anterior del orden esté (pagos_confirmacion = true). La
-- última columna cuenta los vehículos y tipos que hoy recibirían un aviso que esta migración quita (en
-- producción debería dar 0 mientras ningún tipo esté marcado como «vence»).
--
--   SELECT to_regprocedure('public.notify_document_expiry()') IS NOT NULL                AS funcion_existe,
--          (SELECT prosrc NOT LIKE '%bool_and(vd.expires_on is not null)%'
--             FROM pg_proc WHERE oid = to_regprocedure('public.notify_document_expiry()')) AS sin_having,
--          to_regprocedure('public.stamp_vehicle_payment_confirmation()') IS NOT NULL    AS pagos_confirmacion,
--          (SELECT count(*) FROM (
--             SELECT v.id, vd.document_type_id
--               FROM public.vehicles v
--               JOIN public.vehicle_states s ON s.id = v.current_state_id AND NOT s.is_final
--               JOIN public.vehicle_documents vd ON vd.vehicle_id = v.id
--                AND vd.deleted_at IS NULL AND vd.status = 'approved'
--               JOIN public.document_types dt ON dt.id = vd.document_type_id AND dt.expiry_mode IS NOT NULL
--              WHERE v.deleted_at IS NULL
--              GROUP BY v.id, vd.document_type_id
--             HAVING bool_or(vd.expires_on IS NULL) AND bool_or(vd.expires_on IS NOT NULL)) x)
--                                                                                       AS avisos_falsos_hoy;
--
-- Y DESPUÉS: la función existe con la cláusula nueva (con_having = true), anon no la ejecuta ni
-- authenticated tampoco (false, false) y el job sigue programado igual (50 12 * * *).
--
--   SELECT (SELECT prosrc LIKE '%bool_and(vd.expires_on is not null)%'
--             FROM pg_proc WHERE oid = to_regprocedure('public.notify_document_expiry()')) AS con_having,
--          has_function_privilege('anon', 'public.notify_document_expiry()', 'execute')         AS anon_ejecuta,
--          has_function_privilege('authenticated', 'public.notify_document_expiry()', 'execute') AS authenticated_ejecuta,
--          (SELECT schedule FROM cron.job WHERE jobname = 'logistics-document-expiry')          AS cron;

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.notify_document_expiry()') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008161000_documentos_vencimiento_config.sql (notify_document_expiry): va antes que ésta.';
  END IF;
  IF to_regprocedure('public.stamp_vehicle_payment_confirmation()') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008190000_pagos_confirmacion.sql: va antes que ésta.';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.notify_document_expiry() RETURNS void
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
      -- se cortan solos. Un aprobado sin fecha no tiene cuándo vencer: no aporta una fecha, pero SÍ
      -- cubre el tipo (para la regla de cumplimiento del paso 4 nunca venció). Por eso el HAVING: si
      -- el vehículo tiene, de ese tipo, algún aprobado vivo sin fecha, el tipo está cubierto y no
      -- hay nada que avisar, en ninguna etapa.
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
       having bool_and(vd.expires_on is not null)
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

COMMENT ON FUNCTION public.notify_document_expiry() IS 'Trabajo de pg_cron (logistics-document-expiry, diario a las 12:50 UTC, username=postgres). Paso 5 de chapería, llegadas y vencimientos (docs/DECISIONES.md 2026-10-08). Fan-out sobre toda la base: por cada vehículo vivo en una fase no final y cada tipo de documento que vence (document_types.expiry_mode), la MAYOR expires_on entre sus aprobados vivos del tipo. Si el vehículo tiene, de ese tipo, algún aprobado vivo SIN fecha, el tipo está cubierto (un aprobado sin fecha nunca venció, paso 4) y no avisa en ninguna etapa. Avisa tres veces y no a diario (D8): al entrar en la ventana de expiry_warn_days (NULL o 0 = sin esa etapa), el día que vence y el día siguiente; después calla. Renovar corre la mayor fecha y los avisos se cortan solos. Destinatarios: activos y no bloqueados con logistics.document.write y logistics.section.read que ven la logística del vehículo (_user_has_permission, _user_can_access_vehicle_logistics); en los tipos ''request'', además quien registró el vehículo. Una notificación document_expiring por vehículo y destinatario con la lista de tipos (ref_table vehicles). Una etapa ya avisada no se repite, y a lo sumo un aviso por persona y vehículo por día de La Paz. Fechas en La Paz, nunca current_date. Sin EXECUTE para authenticated. NO concederle EXECUTE a un rol de aplicacion.';

REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM anon;
REVOKE ALL ON FUNCTION public.notify_document_expiry() FROM authenticated;
GRANT ALL ON FUNCTION public.notify_document_expiry() TO service_role;

COMMIT;
