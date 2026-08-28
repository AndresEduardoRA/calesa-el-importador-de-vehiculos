-- Agrega la columna "vin" al RETURNS TABLE de search_vehicles_global.
--
-- Motivo: la UI del buscador global implementa la promocion de identificador
-- exacto (docs/buscador-global.md §6.3) — si el termino escrito es EXACTAMENTE
-- un identificador y resuelve a un solo resultado visible, ese resultado se
-- promueve solo, arriba de las secciones. Para el caso "VIN de 17 caracteres",
-- la funcion necesita poder CONFIRMAR del lado del cliente que un vehiculo
-- matcheo por VIN y no por nombre/lote — el WHERE de esta funcion ya filtra
-- por VIN (linea "or public.f_unaccent(lower(coalesce(v.vin, ''))) like ...")
-- pero la columna nunca viajaba en el SELECT, asi que el cliente no tenia con
-- que confirmarlo. Sin este cambio la promocion por VIN no es implementable
-- con confianza: promover sin poder verificar el campo que causo el match
-- seria la fuga inversa de la que trata todo el documento de diseño.
--
-- Cambio minimo: mismo WHERE, mismo orden, misma firma de parametros. Se
-- agrega "vin" al final de la tupla y al select. No es una tabla nueva ni un
-- indice nuevo.
--
-- Postgres no permite agregar una columna a un RETURNS TABLE via CREATE OR
-- REPLACE FUNCTION ("cannot change return type of existing function / Row
-- type defined by OUT parameters is different" — probado localmente). Hace
-- falta DROP + CREATE. Es seguro: ninguna otra funcion ni vista depende de
-- search_vehicles_global (no es SETOF de otra funcion, no hay vistas que la
-- envuelvan), y los permisos se vuelven a otorgar explicitamente abajo.
--
-- Verificado contra scripts/leak-guardrails-smoke.sql: "vin" no esta en la
-- lista de columnas prohibidas que la aserdion BG.7 chequea contra los cuatro
-- RPC del buscador (purchase_price_china, min_price_usd, note, primary_phone,
-- sold_price_usd, fob_usd, buy_now_price, estimated_retail_value, notes,
-- address, auction_note, source_url), asi que este cambio no rompe ese arnes.
--
-- La UI NO muestra el VIN en la fila normal de un resultado de vehiculo: solo
-- lo usa para la comparacion exacta de la funcion de promocion. El diseño
-- original (§7.3) ya especifica nombre/lote/año/foto para la fila de
-- vehiculo, y el VIN no esta enmascarado, asi que no hay ninguna regla que
-- obligue a mostrarlo — agregarlo a la fila seria un campo de mas que nadie
-- pidio.

DROP FUNCTION IF EXISTS "public"."search_vehicles_global"("p_q" "text", "p_limit" integer);

CREATE FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "year" integer, "image_url" "text", "vin" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select v."id", v."name", v."lot", v."year", v."image_url", v."vin"
  from public.vehicles v, params p
  where char_length(p.raw) >= 3
    -- Redundante con la policy "vehicles: leer todos autenticado", y a
    -- proposito: es lo que deja usar los indices parciales WHERE deleted_at IS
    -- NULL.
    and v."deleted_at" is null
    and (
      -- Expresion IDENTICA a la de idx_vehicles_search_trgm (y a `search_text`
      -- de quote_picker_vehicles). Cambiarla —por ejemplo metiendo un
      -- coalesce— deja el indice inservible sin que nada falle. `lot` es NOT
      -- NULL, asi que la concatenacion nunca es NULL.
      public.f_unaccent(lower((v."name" || ' ' || v."lot"))) like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(v."vin", ''))) like '%' || p.q || '%' escape '\'
    )
  order by v."created_at" desc, v."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;

ALTER FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "service_role";

COMMENT ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) IS
'Vehiculos de subasta para el buscador global: nombre, lote y VIN.

EL VIN ES BUSCABLE Y EL TELEFONO NO, y no es contradictorio (§7.4 del documento): un VIN identifica un bien, no una persona; vehicles es USING (true) y el VIN ya se muestra en el drawer de la cotizacion. La simetria no es "identificador => no buscable", es "campo enmascarado => no buscable".

Devuelve seis columnas contra las ~46 que hoy trae getVehiclesListData con select(*): sin buy_now_price, sin estimated_retail_value, sin auction_note, sin source_url. No es que esos datos esten protegidos —no lo estan, la policy es USING (true) mas deleted_at— es que un resultado de buscador no los necesita.

Desde 20260828090000 el SELECT tambien devuelve "vin" (antes solo participaba del WHERE): lo necesita la promocion de identificador exacto de la UI (§6.3) para confirmar que un resultado matcheo por VIN y no por nombre/lote. La fila normal de un resultado de vehiculo en la UI no muestra el VIN — solo se usa para esa comparacion.

Orden por created_at desc con desempate por id, el mismo criterio que /vehiculos (y con el desempate que a esa lista le falta). El §6.1 del documento decia auction_sort_at, que es el orden del selector del cotizador: en un buscador general esconderia todo lo que ya cerro.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';
