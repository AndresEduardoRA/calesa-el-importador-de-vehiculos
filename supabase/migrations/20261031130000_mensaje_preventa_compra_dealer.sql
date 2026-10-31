-- El mensaje de «convert_quote_to_sale» para una Compra dealer USA dice «dealer», como el resto de la interfaz.
--
-- 20261030120000 lo escribió con el nombre anterior del origen («compra directa USA»). El texto es el mismo que
-- DEALER_PRELIMINARY_ONLY (src/features/cotizaciones/lib/quote-validation.ts): el cotizador, «Convertir en venta» y la base
-- tienen que decir lo mismo.
--
-- Qué cambia: UNA línea, el `raise exception` de la rama `dealer`. El resto del cuerpo es el de la base tal cual estaba
-- (pg_get_functiondef antes de esta migración, incluido el comentario del cuerpo que todavía nombra el origen con su nombre
-- viejo: se deja para que el diff sea de esa sola línea). Mismo nombre, firma, SECURITY DEFINER y search_path: las ACL se
-- conservan, y los REVOKE de abajo se repiten porque la red de anon (test/sql-parity/anon-grants.test.ts) no mira la migración original.
--
-- Despliegue: sin orden. Código viejo contra la base nueva: la base dice «dealer» y la interfaz «directa» hasta desplegar; al revés, igual.
-- Rollback: CREATE OR REPLACE con el cuerpo de 20261030120000_compra_directa_usa.sql (la sección convert_quote_to_sale).

BEGIN;

CREATE OR REPLACE FUNCTION public.convert_quote_to_sale(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_quote  public.quotes;
  v_office public.office_vehicles;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Papelera (docs/papelera-vehiculos.md §1.2): una cotización de la
  -- papelera no se convierte en venta. Se trata como inexistente.
  select * into v_quote from public.quotes where id = p_quote_id and deleted_at is null;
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

  -- (5f) adelanta los CHECK quotes_final_requires_vehicle y
  -- quotes_dealer_preventa_chk con un mensaje legible en vez del error crudo de
  -- constraint. Una compra directa USA nunca pasa a final: no tiene vehículo.
  if v_quote.import_source = 'dealer' then
    raise exception 'Una compra dealer USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.';
  elsif v_quote.import_source = 'usa' and v_quote.vehicle_id is null then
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
  -- igual; los dos se sobrescriben a 'sold'. Una unidad en la papelera no se
  -- marca 'sold' (sería escribir una fila escondida).
  if v_quote.office_vehicle_id is not null then
    select * into v_office from public.office_vehicles
     where id = v_quote.office_vehicle_id and deleted_at is null;
    if not found then
      raise exception 'El vehículo vinculado ya no existe o está en la papelera.';
    end if;

    if v_office.status = 'sold' then
      raise exception 'Este vehículo ya figura vendido en el catálogo.';
    end if;
  end if;

  -- (5b) ya existe otra final+active para el mismo vehículo físico. Sólo
  -- aplica con unidad física (vehicle_id u office_vehicle_id): dos finales
  -- sobre el mismo catalog_vehicle_id (China modelo) son ventas legítimas
  -- (sold-vehicles.ts:18-25). Las preventas hermanas no se tocan, sólo se
  -- bloquea esta conversión. Una final hermana en la papelera no cuenta: no
  -- es una venta visible, y bloquearía convertir a su hermana viva.
  if v_quote.vehicle_id is not null or v_quote.office_vehicle_id is not null then
    if exists (
      select 1 from public.quotes
      where id <> p_quote_id
        and kind = 'final'
        and status = 'active'
        and deleted_at is null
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
$function$;

REVOKE ALL ON FUNCTION public.convert_quote_to_sale(p_quote_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.convert_quote_to_sale(p_quote_id uuid) FROM anon;

COMMIT;
