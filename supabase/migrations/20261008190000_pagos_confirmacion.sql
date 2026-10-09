-- Después de la serie «chapería, llegadas y vencimientos» (docs/DECISIONES.md, 2026-10-08): QUIÉN Y
-- CUÁNDO CONFIRMÓ UN PAGO LO PONE LA BASE, NUNCA LA PANTALLA NI LA ACTION.
--
-- El problema. Un pago de vehículo registrado SIN «Confirmado» queda pendiente, y sólo los confirmados
-- cuentan para el % de la chapería (_vehicle_bodywork_truth) y para el total «Confirmado» del panel.
-- La ficha no ofrecía confirmarlo después (ahora sí: «Confirmar», sólo admin y owner), y el alta con
-- «Confirmado» dejaba confirmed_by y confirmed_at en NULL. Además vehicle_payments tiene GRANT ALL de
-- tabla para authenticated (sin GRANT de columna): quien pasa la RLS de escribir (admin no bloqueado y
-- owner, 20261008180000) podía poner a mano cualquier confirmed_by / confirmed_at por la API.
--
-- Qué hace: un trigger BEFORE INSERT OR UPDATE OF is_confirmed, confirmed_by, confirmed_at en
-- public.vehicle_payments (mismo molde que trg_vehicle_notes_stamp / trg_vehicle_notes_author), cuya
-- función es la ÚNICA que decide esas dos columnas. Con sesión (auth.uid() no nulo, lo que ve la API):
--   · INSERT confirmado  → confirmed_by = auth.uid(), confirmed_at = now(), vengan lo que vengan. (Es
--     lo que ya ponen confirm_reservation y release_vehicle_reservation —DEFINER, auth.uid() sigue
--     siendo quien llama—: para ellas el trigger no cambia nada.)
--   · INSERT sin confirmar → confirmed_by y confirmed_at en NULL.
--   · UPDATE false → true  → confirmed_by = auth.uid(), confirmed_at = now().
--   · UPDATE true → false  → los dos en NULL.
--   · UPDATE sin cambio de is_confirmed → los dos conservan su valor de antes: no se falsean por la API
--     (un UPDATE … SET confirmed_by = <otro> no falla, queda sin efecto).
-- Sin sesión (service_role, psql, el seed) no se pisa lo que se escribe: en un INSERT o false → true sólo
-- se completan los que vienen nulos, que es lo que pedía el brief («en el insert, solo si vienen nulos»);
-- true → false los pone en NULL en todo caso. Con sesión no se respeta «sólo si vienen nulos» a propósito:
-- dejar pasar un confirmed_by ajeno en el alta contradice «imposible falsear el autor por la API».
--
-- La confirmación es un camino de ida DESDE LA PANTALLA: no hay «Desconfirmar». La base lo permite
-- (admin y owner editan pagos) y el trigger lo sella limpio; la regla de la pantalla es de la pantalla.
--
-- NO ES RETROACTIVO. Es un trigger: no toca ninguna fila existente. Los pagos ya confirmados con
-- confirmed_by NULL siguen igual, y siguen contando (_vehicle_bodywork_truth y el resto leen
-- is_confirmed, no confirmed_by). Los números de chapería de cualquier vehículo no cambian.
--
-- Qué NO cambia: ninguna política RLS de vehicle_payments (insertar / editar admin y owner, eliminar
-- solo owner, leer, la RESTRICTIVE de la papelera); set_payment_refund; confirm_reservation. La
-- auditoría (log_payment_changes, AFTER INSERT OR UPDATE, DEFINER) corre después y ve la fila ya
-- sellada: new_data lleva el confirmed_by estampado, y el actor de la edición es auth.uid().
--
-- La función del trigger no la ejecuta nadie: sin EXECUTE para PUBLIC, anon ni authenticated (un trigger
-- no necesita EXECUTE de quien lo dispara); service_role, como las demás de la serie. SECURITY INVOKER
-- (auth.uid() es el de quien escribe) y search_path = public.
--
-- DEPENDE de 20261008180000 (pagos_admin), aplicada ANTES que ésta: es la última del orden de aplicación
-- manual. Sin ella, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: que no exista todavía el
-- trigger ni la función (las dos en false) y que la de 20261008180000 esté (paso_previo = true).
--
--   SELECT to_regprocedure('public.stamp_vehicle_payment_confirmation()') IS NOT NULL AS funcion,
--          EXISTS (SELECT 1 FROM pg_trigger
--                   WHERE tgrelid = 'public.vehicle_payments'::regclass
--                     AND tgname = 'trg_vehicle_payments_confirmation' AND NOT tgisinternal) AS trigger_;
--   SELECT EXISTS (SELECT 1 FROM pg_policies
--                   WHERE schemaname = 'public' AND tablename = 'vehicle_payments'
--                     AND policyname = 'vehicle_payments: editar admin y owner') AS paso_previo;
--
-- Y DESPUÉS, la misma consulta: funcion = true y trigger_ = true; y que la función no la ejecute nadie
-- más que service_role:
--
--   SELECT has_function_privilege('anon', 'public.stamp_vehicle_payment_confirmation()', 'EXECUTE') AS anon,
--          has_function_privilege('authenticated', 'public.stamp_vehicle_payment_confirmation()', 'EXECUTE') AS authenticated;
--   -- anon = false, authenticated = false
--
-- Y, de solo lectura, que no cambió ninguna fila (los pagos viejos conservan su sello, NULL o no):
--   SELECT count(*) FILTER (WHERE is_confirmed AND confirmed_by IS NULL) AS confirmados_sin_autor
--     FROM public.vehicle_payments;   -- el mismo número antes y después

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'vehicle_payments'
       AND policyname = 'vehicle_payments: editar admin y owner'
  ) THEN
    RAISE EXCEPTION 'Falta 20261008180000_pagos_admin.sql: va antes que ésta.';
  END IF;
END
$$;

CREATE FUNCTION public.stamp_vehicle_payment_confirmation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    if new.is_confirmed then
      if auth.uid() is not null then
        new.confirmed_by := auth.uid();
        new.confirmed_at := now();
      else
        new.confirmed_by := coalesce(new.confirmed_by, auth.uid());
        new.confirmed_at := coalesce(new.confirmed_at, now());
      end if;
    else
      new.confirmed_by := null;
      new.confirmed_at := null;
    end if;
  elsif new.is_confirmed and not old.is_confirmed then
    if auth.uid() is not null then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    else
      new.confirmed_by := coalesce(new.confirmed_by, auth.uid());
      new.confirmed_at := coalesce(new.confirmed_at, now());
    end if;
  elsif old.is_confirmed and not new.is_confirmed then
    new.confirmed_by := null;
    new.confirmed_at := null;
  elsif auth.uid() is not null then
    new.confirmed_by := old.confirmed_by;
    new.confirmed_at := old.confirmed_at;
  end if;
  return new;
end;
$$;

ALTER FUNCTION public.stamp_vehicle_payment_confirmation() OWNER TO postgres;

COMMENT ON FUNCTION public.stamp_vehicle_payment_confirmation() IS 'BEFORE INSERT OR UPDATE OF is_confirmed, confirmed_by, confirmed_at de vehicle_payments (20261008190000): confirmed_by y confirmed_at los decide sólo esta función. Con sesión: un pago que queda confirmado (alta confirmada o false→true) lleva auth.uid() y now() vengan lo que vengan; sin confirmar, NULL; true→false los limpia; un UPDATE que no cambia is_confirmed conserva los de antes (no se falsean por la API). Sin sesión (service_role, psql) completa sólo los nulos y no pisa lo escrito. SECURITY INVOKER: auth.uid() es el de quien escribe. No toca filas existentes y no mira el rol: eso es la RLS. Mismo molde que stamp_vehicle_note / enforce_vehicle_note_author.';

REVOKE ALL ON FUNCTION public.stamp_vehicle_payment_confirmation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stamp_vehicle_payment_confirmation() FROM anon;
REVOKE ALL ON FUNCTION public.stamp_vehicle_payment_confirmation() FROM authenticated;
GRANT ALL ON FUNCTION public.stamp_vehicle_payment_confirmation() TO service_role;

CREATE TRIGGER trg_vehicle_payments_confirmation BEFORE INSERT OR UPDATE OF is_confirmed, confirmed_by, confirmed_at ON public.vehicle_payments FOR EACH ROW EXECUTE FUNCTION public.stamp_vehicle_payment_confirmation();

COMMIT;
