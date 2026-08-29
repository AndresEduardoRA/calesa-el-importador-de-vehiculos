-- ═══════════════════════════════════════════════════════════════════════════
-- «Convertir en venta»: pasa quotes.kind de 'preliminary' a 'final' y, si la
-- cotización tiene una unidad física (office_vehicle_id, Oficina o China con
-- unidad), marca esa fila como office_vehicles.status = 'sold'. Diseño cerrado
-- en docs/DECISIONES.md, entrada 2026-08-29 («Convertir en venta»: qué se
-- marca, cuál fuente manda, y por qué la venta no toca logística).
--
-- SECURITY DEFINER, pero NO por la trampa de `deleted_at` de docs/PLAN.md
-- (líneas 180-198) / 20260828070000: las dos policies de SELECT en juego,
-- "quotes: leer" y "office_vehicles: leer autenticado", son USING (true), así
-- que ninguna escritura puede autoexcluir la fila nueva de su propia policy.
-- El DEFINER se justifica por otras dos razones: (1) "office_vehicles:
-- admin/owner gestionar" es la única policy de escritura de esa tabla y
-- excluye a un asesor por completo, y la decisión tomada es que cualquier
-- asesor autenticado pueda convertir su propia cotización, no sólo
-- admin/owner; (2) atomicidad — quotes y office_vehicles se escriben en una
-- sola transacción, nunca a medias.
--
-- vehicles (USA) NO se marca: no tiene columna de estado comercial (sólo
-- `sale_status`, que es del scraper de Copart y el próximo scrape la pisa).
-- catalog_vehicles (China modelo) tampoco: es un modelo del que se venden
-- muchos, no una unidad. Para esos dos orígenes la marca sigue siendo la
-- cotización misma (kind='final' AND status='active'), igual que hoy lee
-- getSoldVehicleInfo (queries/sold-vehicles.ts).
--
-- No usa has_permission(): no existe ninguna clave `quotes.*` en el catálogo
-- RBAC (rbac_catalog_seed.sql:176-201); el gate es rol/autoría repetido en
-- SQL, mismo patrón que delete_quote()/set_quote_status().
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_quote  public.quotes;
  v_office public.office_vehicles;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  select * into v_quote from public.quotes where id = p_quote_id;
  if not found then
    raise exception 'Cotización no encontrada';
  end if;

  select role into v_role from public.profiles where id = v_uid;

  -- (5e) autor o admin/owner — calco de delete_quote (remote_schema.sql:1041-1043)
  if v_uid <> v_quote.created_by and v_role not in ('owner', 'admin') then
    raise exception 'Solo el autor o un admin puede convertir esta cotización en venta.';
  end if;

  -- (5d) status='active' Y reports_count=0 — 'reported' nunca se escribe en
  -- status (remote_schema.sql:6397 lo permite pero ningún flujo lo asigna); el
  -- semáforo deriva "reportada" de reports_count > 0 (quote-card-vm.ts:31-33).
  if v_quote.status <> 'active' or v_quote.reports_count > 0 then
    raise exception 'Solo una cotización vigente puede convertirse en venta.';
  end if;

  -- (5a) no-op idempotente: ya es una venta, nada que hacer ni que reportar
  -- como error (evita el error crudo de doble clic).
  if v_quote.kind = 'final' then
    return;
  end if;

  -- (5f) adelanta el CHECK quotes_final_requires_vehicle (:6394) con un
  -- mensaje legible en vez del error crudo de constraint. import_source sólo
  -- tiene tres valores posibles (quotes_import_source_check, :6395).
  if v_quote.import_source = 'usa' and v_quote.vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del inventario vinculado.';
  elsif v_quote.import_source = 'china'
    and v_quote.catalog_vehicle_id is null
    and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del catálogo vinculado.';
  elsif v_quote.import_source = 'office' and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo de oficina vinculado.';
  end if;

  -- (5c) unidad física ya vendida — sólo aplica con office_vehicle_id (Oficina
  -- o China con unidad). 'reserved' y 'withdrawn' NO bloquean: 'reserved' es
  -- el paso previo a vender y 'withdrawn' es info vieja si la venta se cerró
  -- igual; los dos se sobrescriben a 'sold'.
  if v_quote.office_vehicle_id is not null then
    select * into v_office from public.office_vehicles where id = v_quote.office_vehicle_id;
    if not found then
      raise exception 'El vehículo vinculado ya no existe.';
    end if;

    if v_office.status = 'sold' then
      raise exception 'Este vehículo ya figura vendido en el catálogo.';
    end if;
  end if;

  -- (5b) ya existe otra final+active para el mismo vehículo físico. Sólo
  -- aplica con unidad física (vehicle_id u office_vehicle_id): dos finales
  -- sobre el mismo catalog_vehicle_id (China modelo) son ventas legítimas
  -- (sold-vehicles.ts:18-25). Las preventas hermanas no se tocan, sólo se
  -- bloquea esta conversión.
  if v_quote.vehicle_id is not null or v_quote.office_vehicle_id is not null then
    if exists (
      select 1 from public.quotes
      where id <> p_quote_id
        and kind = 'final'
        and status = 'active'
        and (
          (v_quote.vehicle_id is not null and vehicle_id = v_quote.vehicle_id)
          or (v_quote.office_vehicle_id is not null and office_vehicle_id = v_quote.office_vehicle_id)
        )
    ) then
      raise exception 'Este vehículo ya tiene una venta registrada en otra cotización.';
    end if;
  end if;

  update public.quotes set kind = 'final', updated_at = now() where id = p_quote_id;

  if v_quote.office_vehicle_id is not null then
    update public.office_vehicles
       set status = 'sold',
           sold_at = coalesce(sold_at, now()),
           updated_by = v_uid,
           updated_at = now()
     where id = v_quote.office_vehicle_id;
  end if;
end;
$$;

ALTER FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") IS 'Pasa una cotización de preliminary a final y, si tiene office_vehicle_id, marca esa unidad como sold. SECURITY DEFINER porque "office_vehicles: admin/owner gestionar" excluye a un asesor de escribir esa tabla (no por la trampa de deleted_at de docs/PLAN.md: las SELECT de quotes y office_vehicles son USING (true)) y por atomicidad entre las dos tablas. Gate: autor o admin/owner, calco de delete_quote. No toca vehicles (USA) ni catalog_vehicles (China modelo) ni ninguna fase de logística — decisión registrada en docs/DECISIONES.md, entrada 2026-08-29.';

REVOKE ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") TO "service_role";
