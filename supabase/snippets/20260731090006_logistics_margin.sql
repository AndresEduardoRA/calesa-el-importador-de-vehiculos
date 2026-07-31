-- =============================================================================
-- 20260731090006 — get_vehicle_margin(): costo real, desviación y margen
-- -----------------------------------------------------------------------------
-- Qué hace:
--   Crea public.get_vehicle_margin(p_vehicle_id uuid) returns jsonb, que cruza
--   la cotización activa, la venta activa y los gastos reales del vehículo.
--
-- Dos métricas distintas, deliberadamente separadas:
--   · cost_variance_usd = quoted_total_usd - real_cost_usd
--       "¿nos pasamos del presupuesto?" — desviación presupuestaria.
--   · margin_usd        = sale_price_usd  - real_cost_usd
--       margen real. NULL si el vehículo no tiene venta registrada: es más
--       honesto que devolver un número que parece margen y no lo es.
--
-- Seguridad: PL/pgSQL (no SQL puro) para poder hacer RAISE. SECURITY DEFINER
-- porque cruza quotes / sales / vehicle_expenses, cada una con su propia RLS —
-- pero con el chequeo de permiso ADENTRO. PostgREST expone toda función del
-- schema public vía RPC: sin el chequeo interno, cualquier usuario autenticado
-- podría leer costos y margen desde el navegador saltándose la capa queries/.
-- Es el mismo criterio que update_quote_constants() y get_analytics(), que
-- validan el rol dentro de la función.
--
-- Qué asume:
--   · 20260731090001 (has_permission) y 20260731090003 (vehicle_expenses)
--     aplicadas.
--   · public.quotes.computed_total_usd y public.sales.sale_price_usd existen.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    AS $$
declare
  v_result jsonb;
begin
  if not public.has_permission('logistics.margin.read') then
    raise exception 'Sin permisos';
  end if;

  select jsonb_build_object(
    'vehicle_id',        p_vehicle_id,
    'quote_id',          q.id,
    'quoted_total_usd',  q.computed_total_usd,
    'sale_id',           s.id,
    'sale_price_usd',    s.sale_price_usd,
    'real_cost_usd',     coalesce(e.total_usd, 0),
    'real_external_usd', coalesce(e.external_usd, 0),
    'real_internal_usd', coalesce(e.internal_usd, 0),
    'cost_variance_usd', case when q.computed_total_usd is null then null
                              else q.computed_total_usd - coalesce(e.total_usd, 0) end,
    'margin_usd',        case when s.sale_price_usd is null then null
                              else s.sale_price_usd - coalesce(e.total_usd, 0) end
  )
    into v_result
    from (select 1) base
    -- Última cotización activa del vehículo: mismo criterio que get_vehicle_estimate().
    left join lateral (
      select q2.id, q2.computed_total_usd
        from public.quotes q2
       where q2.vehicle_id = p_vehicle_id and q2.status = 'active'
       order by q2.created_at desc
       limit 1
    ) q on true
    -- Venta activa del vehículo (soft delete respetado).
    left join lateral (
      select s2.id, s2.sale_price_usd
        from public.sales s2
       where s2.vehicle_id = p_vehicle_id and s2.deleted_at is null
       order by s2.sale_date desc, s2.created_at desc
       limit 1
    ) s on true
    -- Gastos reales: amount_usd ya viene convertido con el TC snapshot de cada fila.
    left join lateral (
      select
        sum(amount_usd)                                      as total_usd,
        sum(amount_usd) filter (where kind = 'external')     as external_usd,
        sum(amount_usd) filter (where kind = 'internal')     as internal_usd
        from public.vehicle_expenses
       where vehicle_id = p_vehicle_id and deleted_at is null
    ) e on true;

  return v_result;
end;
$$;


ALTER FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") IS
'Costo real vs. cotizado vs. precio de venta de un vehículo. Devuelve jsonb con quoted_total_usd (última quote activa), sale_price_usd (venta activa, null si no hay), real_cost_usd / real_external_usd / real_internal_usd (suma de vehicle_expenses.amount_usd vivos, por kind), cost_variance_usd (cotizado - real: desviación presupuestaria) y margin_usd (venta - real: margen real, NULL si no hay venta registrada).

SECURITY DEFINER con chequeo interno: exige has_permission(''logistics.margin.read'') y levanta ''Sin permisos'' si falla. El chequeo NO puede delegarse a la capa queries/ porque PostgREST expone la función vía RPC directamente al navegador.';


GRANT ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") TO "service_role";
