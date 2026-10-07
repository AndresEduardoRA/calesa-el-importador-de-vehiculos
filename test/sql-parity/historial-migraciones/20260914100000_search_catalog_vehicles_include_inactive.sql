-- ═══════════════════════════════════════════════════════════════════════════
-- search_catalog_vehicles: admin/owner ven archivados del catálogo China
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Un parámetro nuevo es una función DISTINTA en Postgres: un CREATE OR
-- REPLACE con un parámetro más dejaría dos funciones y las llamadas
-- quedarían ambiguas (mismo precedente que update_vehicle_state en
-- 20260907150000_config_state_requirement_rpcs.sql). Por eso DROP + CREATE,
-- y los grants se reemiten porque no se heredan a la firma nueva.
--
-- EL BOOLEANO NO ES EL GATE. catalog_vehicles es SELECT USING (true) y esta
-- función es SECURITY INVOKER, así que cualquiera puede mandar
-- p_include_inactive = true por PostgREST directo. El predicado exige
-- ADEMÁS el rol real vía public.get_my_role() — no la perspectiva simulada,
-- que ni siquiera llega a la base (la cookie de perspectiva es solo de
-- Next.js). El booleano existe únicamente para que la perspectiva simulada
-- pueda recortar: un admin simulando asesor debe ver lo mismo que un
-- asesor real, y el servidor deriva ese booleano en el mismo lugar y con el
-- mismo criterio que `ownOnly` en el buscador (advisorScopeId == null).
--
-- default false a propósito: olvidar el parámetro esconde de más, nunca
-- expone de más.

DROP FUNCTION IF EXISTS "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer);

CREATE OR REPLACE FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer DEFAULT 5, "p_include_inactive" boolean DEFAULT false) RETURNS TABLE("id" "uuid", "description" "text", "model" "text", "year" integer, "image_url" "text", "is_active" boolean)
    LANGUAGE "sql" STABLE
    AS $$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    c."id",
    c."description",
    c."model",
    c."year",
    -- Portada. Subconsulta escalar en el target list: se evalua solo para las
    -- filas que sobreviven al limit, no para todo lo que matchea.
    (
      select i."url"
      from public.catalog_vehicle_images i
      where i.catalog_vehicle_id = c."id"
      order by i.sort_order, i.id
      limit 1
    ),
    c."is_active"
  from public.catalog_vehicles c, params p
  where char_length(p.raw) >= 3
    and (
      c."is_active"
      or (
        coalesce(p_include_inactive, false)
        and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
      )
    )
    -- UNA expresion concatenada, no dos columnas OReadas. Medido a 50k filas:
    -- el indice del §9.1 del documento (sobre description || ' ' || model) NO
    -- sirve para un OR de dos columnas — 172 ms con indice contra 175 ms sin
    -- el —, y si para esta forma: 0,083 ms. Ademas es 3x mas rapida incluso sin
    -- indice, porque llama a f_unaccent una vez y no dos. Es la misma forma que
    -- ya usan `vehicles` (name || ' ' || lot) y quote_picker_vehicles.
    and public.f_unaccent(lower(c."description" || ' ' || coalesce(c."model", '')))
          like '%' || p.q || '%' escape '\'
  order by c."sort_order", c."description", c."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;


ALTER FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) IS 'Catalogo China para el buscador global.

SIN purchase_price_china. Ese campo vive en una tabla USING (true) y hoy ya se renderiza sin ninguna condicion de rol en tres lugares (quote-catalog-card, catalog-detail-body y china-quick-drawer/resumen-tab) — o sea que incluirlo aca no violaria el criterio de "nada que no se obtenga hoy". Se excluye igual, por decision explicita: es una asimetria conocida (docs/PLAN.md, F6) y este buscador no va a ser su cuarta puerta. Tampoco va `note`, ni `fob_usd`.

Que la lista de columnas viva en el RETURNS TABLE y no en un `select` de queries/ es a proposito: el §4.3 del documento proponia reusar PUBLIC_COLUMNS de TypeScript, que ademas no es reusable desde SQL. Asi el gate esta en la base y los tipos generados hacen que leer una columna prohibida no compile.

is_active = true POR DEFECTO, pero admin/owner puede levantarlo con p_include_inactive = true. El booleano NO es el gate: catalog_vehicles es USING (true) y esta funcion es SECURITY INVOKER, asi que cualquiera puede mandar p_include_inactive = true por PostgREST directo — lo que decide es el AND con get_my_role() = ANY (admin, owner), el rol REAL de profiles, no la perspectiva simulada (esa cookie no llega a la base). p_include_inactive existe solo para que la perspectiva simulada pueda recortar de vuelta: un admin simulando asesor lo manda en false, igual que ownOnly en search_leads_scoped. default false a proposito: olvidar el parametro esconde de mas, nunca expone de mas. is_active viaja en el RETURNS TABLE para que la fila se pueda marcar como archivada en la UI.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';


-- Un RPC nuevo nace con EXECUTE para anon por privilegios por defecto
-- (docs/DECISIONES.md, "Buscador global implementado"): el DROP+CREATE de
-- arriba lo vuelve una función nueva a ojos de Postgres, así que le toca el
-- REVOKE explícito de anon igual que a los otros tres RPC del buscador.
REVOKE ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer, "p_include_inactive" boolean) TO "service_role";


-- search_office_vehicles no cambia de comportamiento ni de firma: solo se
-- corrige su COMMENT, que decía "mismo criterio que search_catalog_vehicles"
-- y dejó de ser cierto.

COMMENT ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) IS 'Catalogo Oficina para el buscador global.

ESTA ES LA SUPERFICIE QUE EL §4.3 DEL DOCUMENTO MANDA DECIR EN VOZ ALTA: min_price_usd (el piso de negociacion) y note (observaciones internas) no tienen ninguna proteccion en la base — office_vehicles es USING (true). Su unica defensa era la lista PUBLIC_COLUMNS de src/features/catalogo/queries/office-vehicles.ts mas el tipo OfficeVehiclePublic. Este RETURNS TABLE agrega la tercera y la pone donde faltaba: ninguna de las dos columnas puede salir de aca, ni con un select(*) mal escrito aguas arriba.

Tampoco sale sold_price_usd: esta en PUBLIC_COLUMNS y por eso se lee hoy, pero es el precio real de una venta cerrada y no hace falta para pintar un resultado de buscador.

price_usd SI sale: es el precio publico de venta, el que ya muestra la card de /catalogo. No es un precio interno.

plate es buscable porque es visible (esta en PUBLIC_COLUMNS): la regla dura del §7.1 es que un campo se puede buscar solo si quien busca puede VER ese campo en el resultado.

is_active = true FIJO, sin parametro. A diferencia de search_catalog_vehicles, aca no hay parametro que lo levante para admin/owner — es una asimetria deliberada de esta migracion, no una que falte por hacer.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';
