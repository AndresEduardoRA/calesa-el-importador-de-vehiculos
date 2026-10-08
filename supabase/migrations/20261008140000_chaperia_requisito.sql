-- Paso 3b de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §2.2,
-- §12.7): CHAPERÍA COMO REQUISITO. docs/DECISIONES.md, 2026-10-08.
--
-- El umbral es POR FASE (decisión del dueño, 2026-10-08): vive en la fila del requisito
-- (vehicle_state_requirements.threshold_pct, paso 3a) y no en flow_settings. Esta migración no crea
-- flow_settings.bodywork_paid_threshold_pct ni set_flow_bodywork_threshold.
--
-- Qué deja:
--   1. Tres claves nuevas en el catálogo cerrado de datos: 'bodywork.budget' («Presupuesto de
--      chapería»), 'bodywork.shop' («Chapista») y 'bodywork.threshold_paid' («Chapería pagada
--      (umbral)»). La última es la única que toma umbral: el trigger de forma del 3a se lo exige a ella
--      y se lo rechaza a las demás.
--   2. _vehicle_bodywork_fact(vehículo, clave, umbral) (DEFINER): la clave como la ve quien pregunta,
--      con el molde de aduana (_vehicle_customs_fact). Quien no ve la logística del vehículo recibe
--      siempre false: el mensaje de rechazo no filtra si hay presupuesto. «Pagado» sale de
--      _vehicle_bodywork_truth (la definición única del paso 2): presupuesto 0 cumple; presupuesto o
--      umbral NULL no cumplen; si no, pagado * 100 >= presupuesto * umbral, sin redondeo.
--      Y con un umbral que NO está configurado en ningún requisito, el bit sólo se le contesta a quien
--      lee los montos: si no, probar 1 %, 2 %, … sería un oráculo del % pagado para quien ve la
--      logística pero no los pagos (_vehicle_bodywork_amounts_visible, la regla de la tarjeta).
--   3. _vehicle_field_is_set: tres ramas WHEN que delegan en el hecho. Sigue SECURITY INVOKER y del
--      alias v sólo lee id: la lista UPDATE OF de los triggers de permanencia de vehicles no cambia.
--   4. Permanencia (H2): 'bodywork.threshold_paid' queda fuera de _vehicle_phase_kept (una línea, como
--      los project.* de repuestos): una devolución, un presupuesto que sube o un cambio del dólar
--      paralelo NO se rechazan y el vehículo queda «fuera de regla» (H3, que usa el mismo evaluador).
--      'bodywork.budget' y 'bodywork.shop' sí quedan protegidas: vehicle_bodywork gana los mismos dos
--      triggers genéricos que vehicle_transport.
--   5. vehicle_bodywork_status: meets_threshold (un placeholder NULL desde el paso 2) se reemplaza por
--      thresholds jsonb, los umbrales de la fase actual y de las fases a las que puede pasar. DROP +
--      CREATE (cambia el RETURNS TABLE). Los montos, como antes, sólo a quien lee los pagos.
--   6. vehicle_bodywork_facts(ids) (DEFINER, mismo gate): el lector sin oráculo que usan los espejos de
--      TypeScript (getVehicleFieldFacts), con el bit de cada umbral configurado.
--   7. set_state_requirement_threshold(id, %, % esperado): cambiar el % de un requisito existente.
--      42501 sin logistics.state_config.write, PT409 si el % esperado ya no es el de la fila (la tabla
--      no tiene updated_at: el valor esperado es el precedente de p_expected_state_id), idempotente y
--      auditada como state_requirement_updated.
--
-- NO redefine change_vehicle_state (el mensaje de rechazo conserva la etiqueta «Chapería pagada
-- (umbral)» sin cifras; la pantalla muestra el detalle) ni el resto de los llamadores del evaluador.
-- No toca supabase/seed/03_flujos.sql: nada cambia de comportamiento hasta que el dueño pida una de
-- las claves en una fase desde /configuracion/flujos.
--
-- DEPENDE de 20261008100000 (S1), 20261008110000 (llegadas), 20261008120000 (chapería) y
-- 20261008130000 (umbral por requisito), aplicadas en ese orden y ANTES que ésta. Sin ellas, el DO de
-- abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES y DESPUÉS de aplicar a mano. La primera
-- tiene que dar lo mismo las dos veces (la migración no agrega, borra ni cambia ningún requisito):
-- de_chaperia y con_umbral en 0. La segunda, antes: 0 (el catálogo no tenía claves bodywork.*);
-- después: 3.
--
--   SELECT count(*) FILTER (WHERE kind = 'field')                   AS requisitos_de_dato,
--          count(*) FILTER (WHERE kind = 'field' AND is_blocking)   AS de_dato_bloqueantes,
--          count(*) FILTER (WHERE field_key LIKE 'bodywork.%')      AS de_chaperia,
--          count(*) FILTER (WHERE threshold_pct IS NOT NULL)        AS con_umbral,
--          count(*)                                                 AS requisitos_total
--     FROM public.vehicle_state_requirements;
--
--   SELECT count(*) AS claves_de_chaperia
--     FROM public._vehicle_state_requirement_fields() WHERE field_key LIKE 'bodywork.%';
--
-- No hay tabla, política ni clave de permiso nueva (dos triggers y funciones): rbac-smoke --check no
-- cambia.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.vehicle_notes') IS NULL
     OR to_regclass('public.vehicle_bodywork') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'vehicle_transport'
                       AND column_name = 'workshop_arrived_at') THEN
    RAISE EXCEPTION 'Faltan 20261008100000_vehicle_notes.sql, 20261008110000_llegadas_reales.sql o 20261008120000_chaperia.sql: van antes que ésta.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'vehicle_state_requirements'
                    AND column_name = 'threshold_pct')
     OR to_regprocedure('public._vehicle_state_requirement_threshold_fields()') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008130000_umbral_por_requisito.sql (la plomería del umbral): va antes que ésta.';
  END IF;
END
$$;

-- ── 1. El catálogo cerrado (cuerpo vigente, de 20261008110000, más tres claves) ─────────────
CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields() RETURNS TABLE(field_key text, label text)
    LANGUAGE sql STABLE
    AS $$
  VALUES
    ('transport.carrier',           'Naviera'),
    ('transport.origin_port',       'Puerto de origen'),
    ('transport.destination_port',  'Puerto de destino'),
    ('transport.container_number',  'Contenedor'),
    ('transport.booking_reference', 'Booking / BL'),
    ('transport.departed_at',       'Fecha de salida'),
    ('transport.eta',               'Llegada estimada'),
    ('transport.chile_arrived_at',    'Llegada a Chile'),
    ('transport.workshop_arrived_at', 'Llegada al chapista'),
    ('vehicle.vin',                 'VIN'),
    ('vehicle.current_lead',        'Cliente vinculado'),
    ('customs.dui',                 'Tiene DUI'),
    ('customs.taxes_paid',          'Tributos pagados'),
    ('bodywork.budget',             'Presupuesto de chapería'),
    ('bodywork.shop',               'Chapista'),
    ('bodywork.threshold_paid',     'Chapería pagada (umbral)')
$$;

COMMENT ON FUNCTION public._vehicle_state_requirement_fields() IS 'Catálogo de field_key válidos para un requisito `kind = ''field''` del flujo de vehículos, con su etiqueta legible. Fijo por código (docs/repuestos-y-flujos.md §2.3) — agregar una clave es una migración nueva, no una fila de datos. Usado por el trigger de validación y por la auditoría; NO evalúa si el dato está cargado (eso es _vehicle_field_is_set(), A5b). H8 (20261005160000) suma customs.dui y customs.taxes_paid. 20261008110000 suma transport.chile_arrived_at («Llegada a Chile») y transport.workshop_arrived_at («Llegada al chapista»), las dos llegadas REALES de vehicle_transport. 20261008140000 suma bodywork.budget («Presupuesto de chapería»), bodywork.shop («Chapista») y bodywork.threshold_paid («Chapería pagada (umbral)», la única que toma umbral: _vehicle_state_requirement_threshold_fields()).';

REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM anon;

-- ── 2. Qué clave toma umbral ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_threshold_fields() RETURNS TABLE(field_key text)
    LANGUAGE sql STABLE
    AS $$
  VALUES ('bodywork.threshold_paid')
$$;

COMMENT ON FUNCTION public._vehicle_state_requirement_threshold_fields() IS 'Las claves de _vehicle_state_requirement_fields() que toman un umbral por requisito (vehicle_state_requirements.threshold_pct). Fijo por código, como el catálogo: una clave con umbral lo exige y una sin umbral lo rechaza (trigger de forma y add_state_requirement). Vacía en 20261008130000; 20261008140000 suma bodywork.threshold_paid («Chapería pagada (umbral)»).';

REVOKE ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() FROM anon;

-- ── 3. Quién lee los montos de la chapería de un vehículo ───────────────────────────────────
-- La regla que vehicle_bodywork_status traía escrita adentro (paso 2), en un solo lugar: la usan la
-- tarjeta y el hecho del umbral. Interna e INVOKER: la llaman DEFINER que ya verificaron el acceso.
CREATE FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select public.get_my_role() in ('admin'::public.user_role, 'owner'::public.user_role)
           or (v.current_lead_id is not null
               and public.can_access_lead(v.current_lead_id)
               and not exists (select 1 from unnest(t.payer_lead_ids) l(lead_id)
                                where not public.can_access_lead(l.lead_id)))
      from public.vehicles v
     cross join lateral public._vehicle_bodywork_truth(v.id) t
     where v.id = p_vehicle_id
  ), false)
$$;

ALTER FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) IS '¿Quien pregunta lee los montos de la chapería de este vehículo? La política de lectura de los pagos del cliente: admin y dueño, o quien ve el lead actual del vehículo Y el lead de cada pago que entra en la suma (_vehicle_bodywork_truth.payer_lead_ids). false para un vehículo que no existe. La usan vehicle_bodywork_status (can_read_amounts) y _vehicle_bodywork_fact (el bit de un umbral no configurado). Interna e INVOKER: sin EXECUTE para authenticated. 20261008140000.';

REVOKE ALL ON FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_bodywork_amounts_visible(p_vehicle_id uuid) TO service_role;

-- ── 4. El hecho, sin oráculo ────────────────────────────────────────────────────────────────
CREATE FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL::numeric) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.can_access_vehicle_logistics(p_vehicle_id)
         -- Un vehículo en la papelera no cumple nada (la DEFINER no confía en que la RLS lo esconda).
         and exists (select 1 from public.vehicles v where v.id = p_vehicle_id and v.deleted_at is null)
         and coalesce(case p_field_key
           when 'bodywork.budget' then (
             select b.budget_amount is not null
               from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id)
           when 'bodywork.shop' then (
             select b.shop_company_id is not null
               from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id)
           when 'bodywork.threshold_paid' then (
             select case
                      when t.budget_amount is null or p_threshold is null then false
                      when t.budget_amount = 0 then true
                      -- Un umbral que ningún requisito tiene: sólo a quien lee los montos (sin oráculo del %).
                      when not (exists (select 1 from public.vehicle_state_requirements r
                                         where r.kind = 'field'
                                           and r.field_key = 'bodywork.threshold_paid'
                                           and r.threshold_pct = p_threshold)
                                or public._vehicle_bodywork_amounts_visible(p_vehicle_id)) then false
                      else t.paid_amount * 100 >= t.budget_amount * p_threshold
                    end
               from public._vehicle_bodywork_truth(p_vehicle_id) t)
         end, false)
$$;

ALTER FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) IS 'Paso 3b (docs/DECISIONES.md 2026-10-08): una clave de chapería como la ve quien pregunta, con el molde de aduana (_vehicle_customs_fact): can_access_vehicle_logistics(vehículo), vivo (fuera de la papelera) Y la verdad. Quien no ve la logística del vehículo recibe false siempre, también dentro de change_vehicle_state (DEFINER que conserva auth.uid()): el mensaje no filtra si hay presupuesto. bodywork.budget = budget_amount no NULL (0 vale: no lleva chapería). bodywork.shop = shop_company_id no NULL (el teléfono no cuenta). bodywork.threshold_paid = con _vehicle_bodywork_truth: presupuesto 0 cumple; presupuesto NULL (o sin fila) o umbral NULL no cumplen; si no, paid_amount * 100 >= budget_amount * p_threshold, sin redondeo. Con un umbral que ningún requisito tiene configurado, el bit sólo llega a quien lee los montos (_vehicle_bodywork_amounts_visible): si no, sería un oráculo del % pagado. La llaman _vehicle_field_is_set, vehicle_bodywork_status y vehicle_bodywork_facts.';

REVOKE ALL ON FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM anon;
-- authenticated la ejecuta: la Cadena y la Bandeja llaman al evaluador como INVOKER (como _vehicle_customs_fact).
GRANT ALL ON FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric) TO service_role;

-- ── 5. El evaluador (cuerpo vigente, de 20261008130000, más tres ramas) ─────────────────────
CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL::numeric) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'transport.carrier'           THEN vt.carrier_company_id IS NOT NULL
      WHEN 'transport.origin_port'       THEN vt.origin_port_id IS NOT NULL
      WHEN 'transport.destination_port'  THEN vt.destination_port_id IS NOT NULL
      WHEN 'transport.container_number'  THEN NULLIF(BTRIM(vt.container_number), '') IS NOT NULL
      WHEN 'transport.booking_reference' THEN NULLIF(BTRIM(vt.booking_reference), '') IS NOT NULL
      WHEN 'transport.departed_at'       THEN vt.departed_at IS NOT NULL
      WHEN 'transport.eta'               THEN vt.eta IS NOT NULL
      WHEN 'transport.chile_arrived_at'    THEN vt.chile_arrived_at IS NOT NULL
      WHEN 'transport.workshop_arrived_at' THEN vt.workshop_arrived_at IS NOT NULL
      WHEN 'vehicle.vin'                 THEN NULLIF(BTRIM(v.vin), '') IS NOT NULL
      WHEN 'vehicle.current_lead'        THEN v.current_lead_id IS NOT NULL
      WHEN 'customs.dui'                 THEN public._vehicle_customs_fact(v.id, 'customs.dui')
      WHEN 'customs.taxes_paid'          THEN public._vehicle_customs_fact(v.id, 'customs.taxes_paid')
      WHEN 'bodywork.budget'             THEN public._vehicle_bodywork_fact(v.id, 'bodywork.budget')
      WHEN 'bodywork.shop'               THEN public._vehicle_bodywork_fact(v.id, 'bodywork.shop')
      WHEN 'bodywork.threshold_paid'     THEN public._vehicle_bodywork_fact(v.id, 'bodywork.threshold_paid', p_threshold)
      ELSE false
    END
    FROM public.vehicles v
    LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id
    WHERE v.id = p_vehicle_id
      AND v.deleted_at IS NULL
  ), false)
$$;

COMMENT ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) IS 'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY INVOKER desde 20261001170000: la RLS de vehicle_transport y de vehicles decide qué ve cada llamante; change_vehicle_state() ve todo por ser DEFINER. H8 (20261005160000): customs.dui y customs.taxes_paid se delegan en _vehicle_customs_fact(), que sólo da true a quien ve la logística del vehículo (también dentro de la RPC: sin oráculo). 20261008110000: transport.chile_arrived_at y transport.workshop_arrived_at leen vt (vehicle_transport), no v: la lista UPDATE OF de los triggers de permanencia de vehicles no cambia. Un vehículo sin fila de transporte da false. docs/repuestos-y-flujos.md §2.2, §2.3; docs/DECISIONES.md (A5b-fix, paso de Nacionalización, llegadas reales). 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold (DEFAULT NULL): el umbral del requisito, que le pasan quienes tienen la fila (o el candidato). Una clave que no lo usa lo ignora; las que lo toman las lista _vehicle_state_requirement_threshold_fields(). Mismo cuerpo, mismo ACL y sigue INVOKER. 20261008140000 (chapería como requisito): bodywork.budget, bodywork.shop y bodywork.threshold_paid (la única que usa p_threshold) se delegan en _vehicle_bodywork_fact(v.id, …), con el molde de aduana: del alias v sólo se lee id.';

REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM anon;

-- ── 6. Permanencia (H2): el umbral no se protege, el presupuesto y el chapista sí ───────────
-- _vehicle_phase_kept: cuerpo vigente (de 20261008130000), una línea.
CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_state uuid;
  v_kept  uuid[];
begin
  select v.current_state_id into v_state
    from public.vehicles v
   where v.id = p_vehicle_id and v.deleted_at is null;
  if not found or v_state is null then
    return null;
  end if;
  select coalesce(array_agg(k.id order by k.id), '{}') into v_kept
    from (
      select req.id
        from public.vehicle_state_requirements req
        join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v_state
         and req.is_blocking
         and req.kind = 'field'
         and req.field_key <> 'bodywork.threshold_paid'
         and public._vehicle_field_is_set(p_vehicle_id, req.field_key, req.threshold_pct)
      union all
      select dc.requirement_id
        from public._vehicle_doc_requirement_counts(p_vehicle_id, v_state) dc
       where dc.n_matching >= dc.min_files
    ) k;
  return jsonb_build_object('state', v_state, 'kept', to_jsonb(v_kept));
end;
$$;

COMMENT ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) IS 'H2: los requisitos bloqueantes (dato y documento) de la fase actual del vehículo que hoy se cumplen, con el MISMO evaluador que change_vehicle_state. NULL = sin fase o no vivo. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito. 20261008140000 (chapería como requisito, A5): bodywork.threshold_paid NO se protege (como los project.* de repuestos): una devolución, un presupuesto que sube o un cambio del dólar paralelo no se rechazan, y el vehículo queda «fuera de regla» (H3).';

REVOKE ALL ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) FROM anon;

-- Los mismos dos triggers genéricos que vehicle_transport: vaciar el presupuesto o el chapista que la
-- fase actual pide de forma bloqueante se rechaza (23514). El INSERT no puede vaciar nada; un CASCADE
-- del vehículo o el SET NULL de un taller borrado corren dentro de otro trigger y no frenan.
CREATE TRIGGER trg_vehicle_bodywork_phase_keep_a AFTER DELETE OR UPDATE ON public.vehicle_bodywork FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_after('vehicle_id');
CREATE TRIGGER trg_vehicle_bodywork_phase_keep_b BEFORE DELETE OR UPDATE ON public.vehicle_bodywork FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_before('vehicle_id');

-- ── 7. La tarjeta: los umbrales de la fase actual y de las que siguen ────────────────────────
-- Cambia el RETURNS TABLE (meets_threshold → thresholds): DROP + CREATE.
DROP FUNCTION public.vehicle_bodywork_status(uuid[]);

CREATE FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[])
RETURNS TABLE(
    vehicle_id uuid,
    has_row boolean,
    budget_amount numeric,
    budget_currency text,
    shop_company_id uuid,
    shop_name text,
    shop_phone text,
    notes text,
    updated_at timestamp with time zone,
    workshop_arrived_at date,
    can_read_amounts boolean,
    paid_amount numeric,
    paid_pct numeric,
    bob_per_usd numeric,
    converted_count integer,
    converted_source_amount numeric,
    unconverted_count integer,
    unconverted_source_amount numeric,
    thresholds jsonb
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  return query
    with vis as (
      select v.id, v.current_state_id
        from public.vehicles v
       where v.id = any (coalesce(p_vehicle_ids, array[]::uuid[]))
         and v.deleted_at is null
         and (public.has_permission('logistics.read.all') or public.can_access_vehicle_logistics(v.id))
    )
    select vis.id,
           b.vehicle_id is not null,
           b.budget_amount,
           b.budget_currency,
           b.shop_company_id,
           c.name,
           nullif(btrim(c.phone), ''),
           b.notes,
           b.updated_at,
           vt.workshop_arrived_at,
           a.ok,
           case when a.ok then round(t.paid_amount, 2) end,
           case when a.ok then round(t.paid_pct, 2) end,
           t.bob_per_usd,
           case when a.ok then t.converted_count end,
           case when a.ok then round(t.converted_source_amount, 2) end,
           case when a.ok then t.unconverted_count end,
           case when a.ok then round(t.unconverted_source_amount, 2) end,
           th.list
      from vis
      left join public.vehicle_bodywork b on b.vehicle_id = vis.id
      left join public.contact_companies c on c.id = b.shop_company_id
      left join public.vehicle_transport vt on vt.vehicle_id = vis.id
     cross join lateral public._vehicle_bodywork_truth(vis.id) t
     -- Los montos, sólo a quien hoy lee esos pagos (la política de lectura de los pagos del cliente).
     cross join lateral (select public._vehicle_bodywork_amounts_visible(vis.id) as ok) a
     -- Los umbrales que importan: el de la fase actual, si lo pide, y los de las fases a las que puede
     -- pasar (sus transiciones; sin fase, las iniciales), activas. El bit, con el mismo hecho que la
     -- RPC de cambio de fase; el % del umbral, sólo a quien lee los montos.
     cross join lateral (
       select coalesce(jsonb_agg(jsonb_build_object(
                'state_id', s.id,
                'state_name', s.name,
                'is_current', s.id is not distinct from vis.current_state_id,
                'is_blocking', r.is_blocking,
                'threshold_pct', case when a.ok then r.threshold_pct end,
                'meets', public._vehicle_bodywork_fact(vis.id, 'bodywork.threshold_paid', r.threshold_pct))
              order by (s.id is not distinct from vis.current_state_id) desc, s.sort_order, s.name, s.id), '[]'::jsonb) as list
         from public.vehicle_state_requirements r
         join public.vehicle_states s on s.id = r.state_id
        where r.kind = 'field'
          and r.field_key = 'bodywork.threshold_paid'
          and (s.id is not distinct from vis.current_state_id
               or (s.is_active
                   and case when vis.current_state_id is null then s.is_initial
                            else exists (select 1 from public.vehicle_state_transitions tr
                                          where tr.from_state_id = vis.current_state_id
                                            and tr.to_state_id = s.id) end))
     ) th
     order by vis.id;
end;
$$;

ALTER FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) IS 'La tarjeta «Chapería» (docs/DECISIONES.md 2026-10-08): una fila por vehículo pedido, vivo y al alcance (logistics.read.all o can_access_vehicle_logistics); los demás no aparecen. Presupuesto, moneda, notas y updated_at (para PT409) de vehicle_bodywork (has_row = false sin fila); el chapista con nombre y teléfono LEÍDOS de contact_companies (que un asesor no lee directo); la llegada al chapista de vehicle_transport. Los montos (pagado, %, conversiones y pagos sin tasa) salen de _vehicle_bodywork_truth y SÓLO a quien hoy lee esos pagos (_vehicle_bodywork_amounts_visible, can_read_amounts); a los demás, NULL. bob_per_usd es el de app_settings (lo lee cualquier autenticado). 20261008140000: thresholds (reemplaza a meets_threshold) = los requisitos bodywork.threshold_paid de la fase ACTUAL y de las fases activas a las que el vehículo puede pasar (sus transiciones; sin fase, las iniciales), la actual primero y después por sort_order: [{state_id, state_name, is_current, is_blocking, threshold_pct, meets}]. meets sale de _vehicle_bodywork_fact (el mismo bit que change_vehicle_state); threshold_pct sólo a quien lee los montos (a los demás, NULL: sólo el bit). DEFINER: filtra vehicles.deleted_at explícito.';

REVOKE ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) TO service_role;

-- ── 8. El lector de los espejos de TypeScript ───────────────────────────────────────────────
CREATE FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[])
RETURNS TABLE(vehicle_id uuid, has_budget boolean, has_shop boolean, threshold_met jsonb)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  return query
    select v.id,
           public._vehicle_bodywork_fact(v.id, 'bodywork.budget'),
           public._vehicle_bodywork_fact(v.id, 'bodywork.shop'),
           coalesce((
             select jsonb_object_agg(u.pct::text, public._vehicle_bodywork_fact(v.id, 'bodywork.threshold_paid', u.pct))
               from (select distinct r.threshold_pct as pct
                       from public.vehicle_state_requirements r
                      where r.kind = 'field'
                        and r.field_key = 'bodywork.threshold_paid'
                        and r.threshold_pct is not null) u
           ), '{}'::jsonb)
      from public.vehicles v
     where v.id = any (coalesce(p_vehicle_ids, array[]::uuid[]))
       and v.deleted_at is null
       and public.can_access_vehicle_logistics(v.id)
     order by v.id;
end;
$$;

ALTER FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) IS 'Paso 3b (docs/DECISIONES.md 2026-10-08): las tres claves de chapería de los vehículos pedidos como las ve quien pregunta, para los espejos de TypeScript (getVehicleFieldFacts → isVehicleFieldSet). Una fila por vehículo vivo al alcance (can_access_vehicle_logistics, el gate del hecho); los demás no aparecen. threshold_met = {umbral (numeric(5,2) como texto, «50.00»): cumple} por cada umbral configurado en algún requisito bodywork.threshold_paid: el mismo bit que da _vehicle_bodywork_fact a la RPC de cambio de fase, sin montos. DEFINER, acotada a los ids.';

REVOKE ALL ON FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_bodywork_facts(p_vehicle_ids uuid[]) TO service_role;

-- ── 9. Cambiar el % de un requisito existente ───────────────────────────────────────────────
-- La gemela de set_state_requirement_blocking para el umbral. Sólo USA: los flujos de repuestos y
-- China no tienen claves con umbral. El «cuántos quedarían fuera» al subirlo lo pide la pantalla antes
-- de confirmar, con vehicle_requirement_impact y el % nuevo.
CREATE FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_old        public.vehicle_state_requirements;
  v_state_name text;
  v_label      text;
  v_new        numeric := round(p_threshold_pct, 2);
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id for update;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.kind <> 'field' or not exists (
       select 1 from public._vehicle_state_requirement_threshold_fields() t
        where t.field_key = v_old.field_key) then
    raise exception 'Este requisito no lleva umbral.' using errcode = '22023';
  end if;

  if p_threshold_pct is null then
    raise exception 'El umbral es obligatorio: un porcentaje mayor que 0 y hasta 100.' using errcode = '23502';
  end if;
  if v_new <= 0 or v_new > 100 then
    raise exception 'El umbral tiene que ser mayor que 0 y como mucho 100.' using errcode = '23514';
  end if;

  -- PT409 (no 40001): un % esperado viejo no se resuelve reintentando.
  if v_old.threshold_pct is distinct from round(p_expected_threshold_pct, 2) then
    raise exception 'El umbral de este requisito cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la pantalla para ver cómo quedó.'
      using errcode = 'PT409';
  end if;

  if v_old.threshold_pct = v_new then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;
  select label into v_label from public._vehicle_state_requirement_fields() where field_key = v_old.field_key;

  update public.vehicle_state_requirements
     set threshold_pct = v_new
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_label, v_old.field_key) || ' → ' || coalesce(v_state_name, '?'),
       'threshold_pct', v_old.threshold_pct),
     jsonb_build_object(
       'name', coalesce(v_label, v_old.field_key) || ' → ' || coalesce(v_state_name, '?'),
       'threshold_pct', v_new));
end;
$$;

ALTER FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) OWNER TO postgres;

COMMENT ON FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) IS 'Paso 3b (docs/DECISIONES.md 2026-10-08): cambia el umbral (threshold_pct) de un requisito de dato cuya clave lo toma (_vehicle_state_requirement_threshold_fields(), hoy bodywork.threshold_paid). 42501 sin logistics.state_config.write; 23503 si no existe; 22023 si el requisito no lleva umbral; 23502 sin umbral y 23514 fuera de 0 < x <= 100 (los mismos mensajes que add_state_requirement). PT409 si p_expected_threshold_pct (el % que la pantalla mostraba) ya no es el de la fila: la tabla no tiene updated_at. Lo guarda redondeado a dos decimales; sin cambio no escribe ni audita; con cambio audita state_requirement_updated con el % de antes y el de después. No mueve a nadie: un vehículo que ya está en la fase y deja de cumplir queda «fuera de regla» (H3); el «cuántos quedarían» lo pide la pantalla antes (vehicle_requirement_impact con el % nuevo).';

REVOKE ALL ON FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) FROM anon;
GRANT ALL ON FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.set_state_requirement_threshold(p_id uuid, p_threshold_pct numeric, p_expected_threshold_pct numeric) TO service_role;

COMMIT;
