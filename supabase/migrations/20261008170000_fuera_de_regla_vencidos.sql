-- Después de la serie «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md
-- §13; docs/DECISIONES.md, 2026-10-08): EL AVISO «FUERA DE REGLA» DISTINGUE EL VENCIDO DEL FALTANTE.
--
-- Desde el paso 4 (D6) un documento vencido cuenta como si faltara, y el aviso de la ficha de un vehículo
-- USA decía «falta, subilo y aprobalo en Documentos» aunque el vehículo SÍ tuviera uno aprobado y lo que
-- pasaba era que venció. Esta migración agrega UNA función de lectura que le dice a la ficha cuáles de
-- los documentos que hoy le faltan le faltan PORQUE sus aprobados vencieron, y desde cuándo. La pantalla
-- cambia el «falta» de esos por «venció el 12/11, subí uno nuevo y aprobalo en Documentos».
--
-- ADITIVA: no redefine nada. _vehicle_out_of_rule_missing, vehicle_out_of_rule y change_vehicle_state
-- quedan como están: sus resultados y sus etiquetas no cambian ni un carácter (el motivo de rechazo
-- sigue sin decir «(vencido)», decisión del paso 4).
--
-- Qué deja: vehicle_out_of_rule_expired_docs(vehículo) → (missing_doc, doc_name, expired_on).
--   · De los requisitos de documento BLOQUEANTES de la fase actual que hoy no se cumplen (la misma
--     cuenta que «fuera de regla»: _vehicle_doc_requirement_counts, con la línea del paso 4), los que
--     se cumplirían si los aprobados vencidos contaran: faltan por el mínimo y con los vencidos lo
--     alcanzan. Un tope excedido («hay 3, máx. 2») o un mínimo que ni con los vencidos se alcanza no
--     es «venció»: lo sigue diciendo el detalle de siempre.
--   · missing_doc es la etiqueta de _doc_requirement_shortfall (la de missing_docs, para cruzarlas);
--     doc_name, el nombre del tipo; expired_on, la mayor fecha entre sus aprobados vencidos.
--   · «Vencido» es la negación de la línea de vigencia del paso 4, escrita UNA vez acá
--     (documentos-vencidos-aviso.sql-parity.test.ts la ata al texto de esa línea): vale todo el día D
--     en hora de La Paz, y un aprobado sin fecha no venció nunca.
--   · Mismo gate que vehicle_out_of_rule: autenticado, no bloqueado y can_access_vehicle_logistics del
--     vehículo; sin acceso, vacío (igual que si no hubiera nada). Vacío también en la papelera, sin fase
--     o en una fase final. Sólo vehículos USA: China y repuestos no tienen vencimiento.
--
-- Sin tabla, política, clave de permiso ni GRANT de columna nuevos: rbac-smoke --check no cambia.
--
-- DEPENDE de 20261008150000 (paso 4: vehicle_documents.expires_on y la cuenta con la línea) y de
-- 20261008161000 (paso 5), aplicadas ANTES que ésta: es la última del orden de aplicación manual. Sin
-- ellas, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: que el paso 5 esté
-- (paso_5 = true) y que la función todavía no exista (funcion_existe = false).
--
--   SELECT to_regprocedure('public.request_vehicle_document_renewal(uuid,uuid,uuid,text)') IS NOT NULL
--                                                                                AS paso_5,
--          to_regprocedure('public.vehicle_out_of_rule_expired_docs(uuid)') IS NOT NULL
--                                                                                AS funcion_existe;
--
-- Y DESPUÉS: la función existe, la ejecuta authenticated y no anon (true, true, false).
--
--   SELECT to_regprocedure('public.vehicle_out_of_rule_expired_docs(uuid)') IS NOT NULL AS existe,
--          has_function_privilege('authenticated', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute')
--                                                                                AS authenticated_ejecuta,
--          has_function_privilege('anon', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute')
--                                                                                AS anon_ejecuta;

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'vehicle_documents'
                    AND column_name = 'expires_on') THEN
    RAISE EXCEPTION 'Falta 20261008150000_documentos_vencidos.sql (paso 4, vehicle_documents.expires_on): va antes que ésta.';
  END IF;
  IF to_regprocedure('public.request_vehicle_document_renewal(uuid,uuid,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008161000_documentos_vencimiento_config.sql (paso 5): va antes que ésta.';
  END IF;
END
$$;

CREATE FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) RETURNS TABLE(missing_doc text, doc_name text, expired_on date)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  return query
  with v as (
    select v.id as vid, v.current_state_id as sid
      from public.vehicles v
      join public.vehicle_states s on s.id = v.current_state_id
     where v.id = p_vehicle_id
       and v.deleted_at is null
       and not s.is_final
       and public.can_access_vehicle_logistics(v.id)
  ), counts as (
    select dc.doc_name, dc.min_files, dc.max_files, dc.allowed_mime_types, dc.n_matching,
           ex.n_expired, ex.last_expired
      from v
     cross join lateral public._vehicle_doc_requirement_counts(v.vid, v.sid) dc
      join public.vehicle_state_requirements req on req.id = dc.requirement_id
     cross join lateral (
       select count(vd.id) as n_expired, max(vd.expires_on) as last_expired
         from public.vehicle_documents vd
        where vd.vehicle_id = v.vid
          and vd.document_type_id = req.document_type_id
          and vd.status = 'approved' and vd.deleted_at is null
          and not (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
          and (dc.allowed_mime_types is null
               or vd.mime_type is null
               or vd.mime_type = any(dc.allowed_mime_types))
     ) ex
  )
  select public._doc_requirement_shortfall(c.doc_name, c.n_matching, c.min_files, c.max_files, c.allowed_mime_types),
         c.doc_name,
         c.last_expired
    from counts c
   where c.n_matching < c.min_files
     and c.n_matching + c.n_expired >= c.min_files
   order by c.doc_name;
end;
$$;

ALTER FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) IS 'Después del paso 4 de chapería, llegadas y vencimientos (docs/DECISIONES.md 2026-10-08): de los documentos bloqueantes de la fase ACTUAL que el vehículo no cumple (la cuenta de «fuera de regla», _vehicle_doc_requirement_counts), los que le faltan PORQUE sus aprobados vencieron: no alcanzan el mínimo y con los vencidos lo alcanzarían. missing_doc = la etiqueta de _doc_requirement_shortfall (la de vehicle_out_of_rule.missing_docs); expired_on = la mayor fecha entre esos vencidos. Vencido = la negación de la línea de vigencia del paso 4 (vale todo el día D en La Paz; sin fecha, nunca vence). Un tope excedido o un mínimo que ni con los vencidos se alcanza no figura. Gate: el de vehicle_out_of_rule (can_access_vehicle_logistics); sin acceso, en la papelera, sin fase o en una fase final: vacío. SECURITY DEFINER: corre las internas de H2/H3. Sólo lectura; no cambia vehicle_out_of_rule ni change_vehicle_state.';

REVOKE ALL ON FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid) TO service_role;

COMMIT;
