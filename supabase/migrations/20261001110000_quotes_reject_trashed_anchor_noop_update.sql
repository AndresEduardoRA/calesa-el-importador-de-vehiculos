-- =============================================================================
-- 20261001110000 — quotes_reject_trashed_anchor() ya no rechaza un touch sin
-- cambio real de ancla
-- -----------------------------------------------------------------------------
-- HALLAZGO (investigando por qué `./scripts/rbac-smoke.sh --check` reportaba
-- un diff en `quotes` desde el 2026-09-18): el `UPDATE` genérico que
-- `scripts/rbac-smoke.sql` corre por tabla barrida (`update <tabla> set <primera
-- columna no-PK> = <misma columna>`, sin `WHERE`) elige `vehicle_id` para
-- `quotes` — es la primera columna por `attnum` después de la PK. Postgres
-- dispara un trigger `BEFORE UPDATE OF vehicle_id, catalog_vehicle_id,
-- office_vehicle_id` cuando esas columnas APARECEN en el `SET`, sin importar
-- si el valor cambia. Dos cotizaciones del seed ya anclan a vehículos con
-- `deleted_at` seteado (coincidencia de la aritmética modular del seed, no
-- deriva de ninguna migración del rango 20260918140000→20260922120000), así
-- que ese no-op dispara `quotes_reject_trashed_anchor()` y aborta la
-- sentencia entera para owner/admin (tocan toda la tabla por RLS) y para el
-- asesor dueño de una de esas dos filas — `P0001`, sin relación con permisos.
--
-- NO ES SOLO UN ARTEFACTO DEL SMOKE: `src/features/cotizaciones/usa/actions/
-- quotes.ts` (`updateQuote`) arma su `UPDATE` incluyendo siempre `vehicle_id`
-- en el `SET`, aunque el usuario edite precio, notas o estado y no el
-- vehículo. Cualquier cotización USA viva cuyo ancla haya quedado en la
-- papelera —por ejemplo una adoptada por la futura etapa 6 del legado, que el
-- propio comentario de la función ya anticipa como "historia real, no una
-- acción nueva"— puede chocar con este mismo `P0001` crudo al editar un campo
-- que no tiene nada que ver con el vehículo.
--
-- QUÉ PEDÍA EL DISEÑO: el hallazgo que motivó el trigger
-- (docs/DECISIONES.md, 2026-09-18, "Pendiente para la etapa 5") era
-- específicamente sobre CREAR una cotización nueva con un enlace viejo
-- (`?catalog_vehicle_id=`/`?office_vehicle_id=`) que seguía anclando a un
-- vehículo en la papelera — el `INSERT` no lo comprobaba. El propio
-- `COMMENT ON FUNCTION` de 20260918140000 dice "rechaza CREAR o RE-ANCLAR":
-- nunca "tocar sin cambiar". La implementación quedó más estricta que esa
-- intención porque no compara `NEW` contra `OLD`.
--
-- EL FIX: agregar `(TG_OP = 'INSERT' OR NEW.<col> IS DISTINCT FROM
-- OLD.<col>)` a cada uno de los tres chequeos, antes del `EXISTS` que mira
-- `deleted_at`. En un `INSERT` no existe `OLD`: el guard arranca por
-- `TG_OP = 'INSERT'` (siempre verdadero ahí) y preserva exactamente el
-- bloqueo de alta que es el caso real documentado. El trigger en sí
-- (`BEFORE INSERT OR UPDATE OF vehicle_id, catalog_vehicle_id,
-- office_vehicle_id`) NO cambia — sigue disparando por la sola presencia de
-- esas columnas en el `SET`; lo que cambia es que, en un `UPDATE`, sólo
-- rechaza si el valor realmente cambió. Un RE-ANCLAJE real a un vehículo en
-- la papelera sigue rechazado exactamente igual que antes.
--
-- Verificado a mano (transacciones con ROLLBACK, como owner/admin/advisor):
--   · `update quotes set vehicle_id = vehicle_id` (sin WHERE) — antes fallaba
--     con P0001 para las dos filas que anclan a un vehículo trashed; ahora
--     pasa.
--   · Cambiar de verdad `vehicle_id`/`catalog_vehicle_id`/`office_vehicle_id`
--     a un ancla en la papelera — sigue rechazado, mismo mensaje.
--   · `INSERT` de una cotización nueva anclada a un vehículo en la papelera
--     — sigue rechazado (el caso real que motivó el trigger).
--   · `./scripts/rbac-smoke.sh --check` vuelve a salir limpio para `quotes`
--     sin necesidad de regenerar `docs/rbac/baseline.csv` (el baseline
--     commiteado es anterior a la migración que introdujo el bug, así que ya
--     reflejaba el estado correcto que este fix restaura).
--
-- Sin REVOKE nuevo: la función ya existía, CREATE OR REPLACE no toca ACLs.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.quotes_reject_trashed_anchor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  -- Transparente sin usuario, a propósito (mismo criterio que
  -- assert_not_blocked, 20260803170000): el seed y una futura migración de
  -- adopción del legado (etapa 6) insertan/tocan cotizaciones de vehículos
  -- que YA estaban en la papelera antes de que este mecanismo existiera —
  -- eso es historia real, no un usuario anclando una cotización nueva a
  -- través de un link viejo. auth.uid() IS NULL es exactamente esa señal.
  if auth.uid() is null then
    return new;
  end if;

  if new.vehicle_id is not null
     and (TG_OP = 'INSERT' or new.vehicle_id is distinct from old.vehicle_id)
     and exists (select 1 from public.vehicles where id = new.vehicle_id and deleted_at is not null) then
    raise exception 'Ese vehículo está en la papelera; no se puede cotizar.';
  end if;
  if new.catalog_vehicle_id is not null
     and (TG_OP = 'INSERT' or new.catalog_vehicle_id is distinct from old.catalog_vehicle_id)
     and exists (select 1 from public.catalog_vehicles where id = new.catalog_vehicle_id and deleted_at is not null) then
    raise exception 'Ese modelo está en la papelera; no se puede cotizar.';
  end if;
  if new.office_vehicle_id is not null
     and (TG_OP = 'INSERT' or new.office_vehicle_id is distinct from old.office_vehicle_id)
     and exists (select 1 from public.office_vehicles where id = new.office_vehicle_id and deleted_at is not null) then
    raise exception 'Esa unidad está en la papelera; no se puede cotizar.';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."quotes_reject_trashed_anchor"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."quotes_reject_trashed_anchor"() IS 'Rechaza crear o RE-ANCLAR de verdad una cotización a un vehículo/modelo/unidad que está en la papelera (docs/papelera-vehiculos.md §11 etapa 5, hallazgo de la 3a: un link viejo ?catalog_vehicle_id=/?office_vehicle_id= seguía pudiendo crear una cotización nueva). NO rechaza un UPDATE que incluye la columna en el SET pero no cambia su valor (20261001110000: el BEFORE UPDATE OF dispara por presencia de la columna, no por cambio de valor — sin este guard, cualquier UPDATE que toque vehicle_id/catalog_vehicle_id/office_vehicle_id sin cambiarlo, como el que arma updateQuote() incluyendo siempre vehicle_id, fallaba igual que un re-anclaje real). SECURITY DEFINER: sin eso la RESTRICTIVE de SELECT de la raíz le escondería la fila y nunca podría rechazarla. auth.uid() IS NULL (seed, migraciones, la futura adopción del legado) pasa sin chequeo: es historia, no una acción nueva.';

COMMIT;
