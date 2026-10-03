-- =============================================================================
-- 20261003100000 — Repuestos: la cotización guarda la bodega de EEUU de origen
-- -----------------------------------------------------------------------------
-- Hasta acá el encabezado del cotizador decía «Origen: Bodega EEUU» como una
-- etiqueta fija en el código (QUOTE_ORIGIN_LABEL). La planilla real dice de dónde
-- vienen las piezas («MIAMI»): es una de las bodegas de Contactos. Esta migración
-- le da a la cotización su propia columna.
--
-- QUÉ ENTRA
--   1. part_quotes.warehouse_company_id: la bodega elegida, una empresa de
--      contact_companies (la categoría con propósito bodega_eeuu, §3.3). NULL = sin
--      elegir (opcional: una cotización se arma sin saber todavía de qué bodega
--      sale). ON DELETE SET NULL, como las cinco columnas de empresa de part_items:
--      borrar la empresa no se frena, pero «Dónde aparece» y el aviso de borrado
--      cuentan estas cotizaciones (contactos/queries/empresas.ts).
--   2. Privilegios: la columna se puede EDITAR en un borrador (la RLS «part_quotes:
--      editar» ya exige parts.quote.write y status = 'draft'); no se escribe al
--      crear (part_quotes sigue sin INSERT directo: create_part_quote no cambia de
--      firma y la acción la guarda justo después). REVOKE de la columna a anon y
--      PUBLIC, estático.
--   3. enforce_part_quote_warehouse (trigger, SECURITY DEFINER): la empresa elegida
--      existe y es COMPARTIDA. Sin él, quien tiene parts.quote.write podría apuntar la
--      columna a cualquier uuid que conozca (una empresa privada de otra persona) y
--      leer su nombre por parts_contact_names. DEFINER porque contact_companies es de
--      RLS admin/owner y quien cotiza puede ser otro rol. Sólo mira cuando la columna
--      cambia: una cotización cuya bodega pasó a privada después se sigue guardando.
--   4. parts_contact_names (CREATE OR REPLACE, el cuerpo de 20261002300000 con UNA
--      rama más): nombra también a la bodega de una cotización, sólo para quien puede
--      leer cotizaciones (parts.quote.write o parts.cost.read; la función es DEFINER y
--      no pasa por la RLS de part_quotes, así que el gate está escrito en el cuerpo).
--      Es lo que permite mostrar el nombre de una bodega que ya no figura entre las
--      opciones (cambió de categoría o pasó a privada) sin dejar un uuid en pantalla.
--
-- DATOS: ninguno. Sin backfill: las cotizaciones que ya existan quedan con la bodega
-- sin elegir y el encabezado lo dice.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE estático y con firma completa en la
-- función nueva y en parts_contact_names (un CREATE OR REPLACE repite el suyo); no hay
-- tablas ni políticas nuevas.
--
-- REVERSIÓN: DROP TRIGGER trg_part_quotes_warehouse; DROP FUNCTION
-- enforce_part_quote_warehouse(); ALTER TABLE part_quotes DROP COLUMN
-- warehouse_company_id (se pierde sólo la bodega elegida); y volver a aplicar el
-- parts_contact_names de 20261002300000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La columna
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."part_quotes" ADD COLUMN "warehouse_company_id" "uuid";

COMMENT ON COLUMN "public"."part_quotes"."warehouse_company_id" IS 'La bodega de EEUU de donde vienen las piezas del bloque importado: una empresa de contact_companies (propósito bodega_eeuu, §3.3), compartida. NULL = sin elegir. ON DELETE SET NULL. Se edita mientras la cotización es un borrador (GRANT UPDATE de la columna); su nombre lo resuelve parts_contact_names(), que la nombra aunque ya no figure entre las opciones. enforce_part_quote_warehouse rechaza una empresa que no existe o no es compartida.';

CREATE INDEX "part_quotes_warehouse_company_id_idx" ON "public"."part_quotes" USING "btree" ("warehouse_company_id");

ALTER TABLE "public"."part_quotes"
    ADD CONSTRAINT "part_quotes_warehouse_company_id_fkey" FOREIGN KEY ("warehouse_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 2. Privilegios de la columna
-- -----------------------------------------------------------------------------
-- La tabla ya está cerrada a anon (REVOKE ALL en 20261002360000); el de la columna
-- queda escrito igual, para que nadie tenga que deducirlo.

REVOKE ALL ("warehouse_company_id") ON TABLE "public"."part_quotes" FROM PUBLIC;
REVOKE ALL ("warehouse_company_id") ON TABLE "public"."part_quotes" FROM "anon";
GRANT UPDATE ("warehouse_company_id") ON TABLE "public"."part_quotes" TO "authenticated";

-- -----------------------------------------------------------------------------
-- 3. La bodega existe y es compartida
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_part_quote_warehouse"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  -- Sólo cuando la columna cambia: la bodega de una cotización vieja puede haber pasado
  -- a privada o salido de la categoría y la cotización se sigue guardando.
  if new.warehouse_company_id is not null
     and (tg_op = 'INSERT' or new.warehouse_company_id is distinct from old.warehouse_company_id) then
    if not exists (
      select 1 from public.contact_companies c
       where c.id = new.warehouse_company_id and c.visibility = 'shared'
    ) then
      raise exception 'La bodega elegida no existe o no es una empresa compartida de Contactos.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_quote_warehouse"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_quote_warehouse"() IS 'BEFORE INSERT OR UPDATE OF warehouse_company_id de part_quotes: la empresa elegida existe y es compartida (23514 si no). Sólo se evalúa cuando la columna cambia. SECURITY DEFINER porque contact_companies es de RLS admin/owner y quien cotiza puede ser otro rol; no es invocable a mano (sin EXECUTE para nadie salvo service_role).';

REVOKE ALL ON FUNCTION "public"."enforce_part_quote_warehouse"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_quote_warehouse"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_quote_warehouse"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_quote_warehouse"() TO "service_role";

CREATE TRIGGER "trg_part_quotes_warehouse" BEFORE INSERT OR UPDATE OF "warehouse_company_id" ON "public"."part_quotes" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_quote_warehouse"();

-- -----------------------------------------------------------------------------
-- 4. parts_contact_names: también la bodega de una cotización
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002300000 con UNA rama más.

CREATE OR REPLACE FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[])
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  -- Sólo empresas que algún repuesto referencia Y que vienen en p_ids: no es una
  -- forma de volcar el directorio. Sigue nombrando una empresa que pasó a
  -- privada después de usarse (§3.4). Las que sólo referencia una compra (B7) se
  -- nombran únicamente con parts.cost.read, y las que sólo referencia una
  -- cotización (la bodega de origen), con parts.quote.write o parts.cost.read.
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any (coalesce(p_ids, '{}'::uuid[]))
       and (
         exists (
           select 1
             from public.part_items i
            where i.supplier_company_id = c.id
               or i.us_warehouse_company_id = c.id
               or i.courier_company_id = c.id
               or i.carrier_company_id = c.id
               or i.workshop_company_id = c.id
         )
         or (
           public.has_permission('parts.cost.read')
           and exists (
             select 1
               from public.part_purchases pu
              where pu.supplier_company_id = c.id
           )
         )
         or (
           (public.has_permission('parts.quote.write') or public.has_permission('parts.cost.read'))
           and exists (
             select 1
               from public.part_quotes q
              where q.warehouse_company_id = c.id
           )
         )
       )
     order by c.name;
end;
$$;

ALTER FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que algún repuesto referencia como proveedor, bodega EEUU, transportista, naviera o taller, con parts.project.read; las que referencia una compra como proveedor, sólo para quien además tiene parts.cost.read (B7); y las que una cotización tiene de bodega de origen, sólo para quien además tiene parts.quote.write o parts.cost.read. Acotada a los ids que se le pasan (no vuelca el directorio) y sigue nombrando a una empresa que pasó a privada después de usarse (§3.4). SECURITY DEFINER: la RLS de contactos es de admin/owner por rol, y la de part_purchases y part_quotes de claves de costo y de cotizar — por eso el gate de esas ramas está en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "service_role";

COMMIT;
