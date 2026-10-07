-- =============================================================================
-- 20261007110000 — Crear una declaración YA con su vehículo, todo o nada
-- -----------------------------------------------------------------------------
-- La ficha /logistica/vehiculo/[id] gestiona la DUI del vehículo (crear una que ya lo incluya, sumarlo
-- a una existente, editarla, sacarlo). Sumar, editar y sacar ya tienen su escritura; crear NO: la
-- action `createCustomsDeclaration` inserta la fila de `customs_declarations` y no devuelve su id, así
-- que el vínculo con el vehículo tendría que ser un segundo viaje. Si ese segundo viaje falla (el
-- vehículo ya está en otra DUI activa, su fase tiene la ventana de la declaración apagada: 23514) la
-- declaración queda creada, vacía y huérfana. Una función lo hace en UNA transacción: o quedan las
-- dos filas, o ninguna.
--
-- SECURITY INVOKER a propósito: la RLS de las dos tablas sigue siendo el candado (insertar una DUI
-- exige `logistics.customs.write`; vincular el vehículo, además, verlo) y los triggers de la ventana
-- (`customs_declaration_vehicle_window`) y de la permanencia (`customs_keep_*`) disparan igual, así que
-- el 23514 de «esta fase no arma la declaración» llega con su mensaje ya redactado y revierte la
-- declaración. Por lo mismo no hay `RETURNING`: quien sólo puede ESCRIBIR declaraciones (sin
-- `logistics.read.all`) no ve la fila que acaba de insertar hasta que tiene un vehículo suyo, y un
-- `INSERT … RETURNING` la rechazaría. El id se genera antes y se devuelve tal cual.
--
-- Los dos únicos del dominio se traducen acá, con su mensaje, conservando SQLSTATE 23505:
--   customs_declarations_dui_number_uq             «Ya existe una declaración con ese número de DUI.»
--   customs_declaration_vehicles_active_vehicle_uq «Ese vehículo ya está en otra declaración activa.»
--
-- Comportamiento observable para lo existente: ninguno. Función nueva; no toca tablas ni políticas.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.create_customs_declaration_with_vehicle(
  p_vehicle_id uuid,
  p_dui_number text DEFAULT NULL,
  p_aforo_channel text DEFAULT NULL,
  p_accepted_at date DEFAULT NULL,
  p_tax_due_date date DEFAULT NULL,
  p_broker_company_id uuid DEFAULT NULL,
  p_customs_warehouse text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
declare
  v_id         uuid := gen_random_uuid();
  v_constraint text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.customs.write') then
    raise exception 'No tenés permiso para crear declaraciones de aduana.'
      using errcode = '42501';
  end if;
  if p_vehicle_id is null then
    raise exception 'Falta indicar el vehículo de la declaración.'
      using errcode = '22023';
  end if;
  -- Leída como quien llama: un vehículo en la papelera o fuera de su alcance no existe para él.
  if not exists (
    select 1 from public.vehicles v where v.id = p_vehicle_id and v.deleted_at is null
  ) then
    raise exception 'No se encontró el vehículo.' using errcode = 'P0002';
  end if;

  begin
    insert into public.customs_declarations
      (id, dui_number, aforo_channel, accepted_at, tax_due_date,
       broker_company_id, customs_warehouse, notes, created_by)
    values
      (v_id,
       nullif(btrim(p_dui_number), ''),
       nullif(btrim(p_aforo_channel), ''),
       p_accepted_at,
       p_tax_due_date,
       p_broker_company_id,
       nullif(btrim(p_customs_warehouse), ''),
       nullif(btrim(p_notes), ''),
       auth.uid());

    -- El trigger de la ventana rechaza (23514) si la fase del vehículo no deja armar la declaración;
    -- como corre en esta misma transacción, la declaración de arriba se revierte con él.
    insert into public.customs_declaration_vehicles (declaration_id, vehicle_id, added_by)
    values (v_id, p_vehicle_id, auth.uid());
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'customs_declarations_dui_number_uq' then
        raise exception 'Ya existe una declaración con ese número de DUI.'
          using errcode = '23505';
      elsif v_constraint = 'customs_declaration_vehicles_active_vehicle_uq' then
        raise exception 'Ese vehículo ya está en otra declaración activa.'
          using errcode = '23505';
      end if;
      raise;
  end;

  return v_id;
end;
$$;

ALTER FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) OWNER TO postgres;

COMMENT ON FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) IS
  'Crea una declaración de aduana (customs_declarations) y le suma el vehículo (customs_declaration_vehicles) en una transacción: todo o nada. Devuelve el id de la declaración. SECURITY INVOKER: la RLS y los triggers de la ventana de fase (23514) y de la permanencia siguen mandando, y un rechazo revierte también la declaración. 23505 con mensaje propio si el número de DUI ya existe o el vehículo ya está en otra declaración activa. 42501 sin logistics.customs.write; P0002 si el vehículo no existe o no se ve.';

REVOKE ALL ON FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) FROM anon;
GRANT ALL ON FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.create_customs_declaration_with_vehicle(uuid, text, text, date, date, uuid, text, text) TO service_role;

COMMIT;
