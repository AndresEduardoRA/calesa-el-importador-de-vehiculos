-- =============================================================================
-- 20261003120000 — La vitrina de un vehículo se publica con una clave, no con un rol
-- -----------------------------------------------------------------------------
-- Hasta hoy publicar un vehículo en elimportadordevehiculos.com (is_public,
-- public_highlight, public_price_usd, public_price_note) lo cerraban tres capas
-- que miraban el ROL: la pantalla (isAdminOrOwner / canManage), la action
-- (checkAdminOrOwner) y la RLS (vehicles: «editar» sólo deja al asesor que creó
-- el vehículo; catalog_vehicles y office_vehicles son FOR ALL de admin/owner).
-- Un asesor que no creó el vehículo recibía 0 filas.
--
-- QUÉ ENTRA
--   1. La clave vehicles.showcase.write («Publicar en la vitrina del sitio»),
--      concedida a owner, admin y advisor por roles.key, ON CONFLICT DO NOTHING,
--      con el guardián de role_permissions apagado alrededor del INSERT
--      (como en 20260912110000 y en B9/B10).
--   2. set_vehicle_showcase(p_origin, p_id, p_patch): UNA RPC SECURITY DEFINER
--      que escribe SÓLO las cuatro columnas de vitrina de las tres tablas
--      (vehicles = 'usa', catalog_vehicles = 'china', office_vehicles =
--      'office'). Es el punto de enforcement de la clave.
--   3. apply_vehicle_public_price(…): la otra mitad. El precio público
--      (public_price_from/to/version/blue/official/at) lo calcula el motor de
--      TypeScript y lo materializa el servidor DESPUÉS de publicar o de cambiar
--      el override. Con el cliente del usuario y la RLS de arriba, ese UPDATE de
--      un asesor que no creó el vehículo no falla: devuelve cero filas, y el
--      precio público queda viejo sin ningún error. Esta RPC escribe sólo esas
--      seis columnas.
--
-- POR QUÉ UNA RPC Y NO UNA POLÍTICA. «El asesor gana sólo las columnas de
-- vitrina.» Una política de UPDATE no puede acotar columnas: abrirla para quien
-- tenga la clave dejaría escribir la fila ENTERA (estado, precios de compra,
-- creador…) a cualquiera que llame a la API con su sesión. Una función con una
-- lista cerrada de columnas sí. Las políticas de las tres tablas NO se tocan: lo
-- que la RLS le negaba a un asesor sigue negado, salvo por esta puerta.
--
-- LO QUE LA RPC CHEQUEA (en este orden)
--   · sesión + cuenta no bloqueada (el «vehicles: editar» ya excluía bloqueados);
--   · la clave vehicles.showcase.write — la perspectiva es simulación de UI y
--     NO entra acá: se evalúa la clave real de la persona;
--   · el origen, la forma del parche (sólo las cuatro claves de vitrina, con su
--     tipo; 'office' no tiene public_price_usd ni public_price_note: su precio
--     público es price_usd, que no es de vitrina) y el precio no negativo;
--   · que el vehículo exista Y NO ESTÉ EN LA PAPELERA. Un vehículo en la papelera
--     no se publica: el error trae HINT 'en_papelera' y un mensaje que le dice a
--     la persona qué hacer. Estas funciones corren como postgres y no pasan por
--     las RESTRICTIVE de «fuera de la papelera», así que el filtro es explícito
--     (y está clasificado en test/sql-parity/trash-readers.ts).
--
-- LO QUE NO TOCA: web_settings.show_* (los interruptores del sitio por origen)
-- ni la marca «vitrina» de las fases (vehicle_states.is_public_listing): son de
-- configuración, no de la ficha de un vehículo. Tampoco ninguna otra columna de
-- las tres tablas, ni el trigger de aviso al sitio: notify_web_content_revalidate()
-- sigue disparándose por sentencia sobre cada UPDATE.
--
-- apply_vehicle_public_price CONFÍA EN LOS NÚMEROS QUE RECIBE: no puede
-- recalcularlos (el motor vive en TypeScript). Lo que habilita no es nuevo —quien
-- tiene la clave ya fija el override de la BASE (public_price_usd), y de él sale
-- el rango— pero conviene decirlo: la clave permite acotar el rango público de un
-- vehículo, no sólo publicarlo. La base conserva los CHECK de par y de orden
-- (from/to ambos o ninguno, to >= from) y esta función suma «no negativo».
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con
-- firma completa en cada función; EXECUTE sólo para authenticated y service_role.
-- Ninguna tabla nueva, ninguna política nueva.
--
-- DATOS: ninguno salvo la fila de la clave y sus tres concesiones.
--
-- REVERSIÓN: DROP FUNCTION de las dos RPC; DELETE de la clave (role_permissions
-- cae por ON DELETE CASCADE). Las pantallas y actions que la usan se revierten
-- con el commit.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. set_vehicle_showcase: publicar / despublicar / destacar / precio y nota
-- -----------------------------------------------------------------------------
-- p_patch es un objeto jsonb con SÓLO las claves que cambian. Una clave presente
-- con valor null es una escritura (borrar el override de precio o la nota); una
-- ausente no toca la columna. Es la semántica del `patch` de TypeScript
-- (`!== undefined`), que viaja tal cual.

CREATE OR REPLACE FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := "auth"."uid"();
  v_key text;
  v_allowed text[];
  v_has_price boolean;
  v_price numeric;
  v_exists boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('vehicles.showcase.write') then
    raise exception 'No tenés permiso para publicar vehículos en el sitio.'
      using errcode = '42501';
  end if;

  if "p_origin" is null or "p_origin" not in ('usa', 'china', 'office') then
    raise exception 'Origen inválido: %.', coalesce("p_origin", 'null')
      using errcode = '22023';
  end if;

  if "p_patch" is null or jsonb_typeof("p_patch") <> 'object' or "p_patch" = '{}'::jsonb then
    raise exception 'No hay nada para guardar.' using errcode = '22023';
  end if;

  -- Lista cerrada de claves. Oficina no tiene override ni nota de precio.
  v_allowed := case "p_origin"
    when 'office' then array['is_public', 'public_highlight']
    else array['is_public', 'public_highlight', 'public_price_usd', 'public_price_note']
  end;

  for v_key in select jsonb_object_keys("p_patch") loop
    if not (v_key = any (v_allowed)) then
      raise exception 'El campo % no se edita desde la vitrina.', v_key
        using errcode = '22023';
    end if;
  end loop;

  if "p_patch" ? 'is_public' and jsonb_typeof("p_patch" -> 'is_public') <> 'boolean' then
    raise exception 'is_public tiene que ser verdadero o falso.' using errcode = '22023';
  end if;
  if "p_patch" ? 'public_highlight' and jsonb_typeof("p_patch" -> 'public_highlight') <> 'boolean' then
    raise exception 'public_highlight tiene que ser verdadero o falso.' using errcode = '22023';
  end if;

  v_has_price := "p_patch" ? 'public_price_usd';
  if v_has_price then
    if jsonb_typeof("p_patch" -> 'public_price_usd') not in ('number', 'null') then
      raise exception 'El precio público tiene que ser un número.' using errcode = '22023';
    end if;
    v_price := nullif("p_patch" ->> 'public_price_usd', '')::numeric;
    if v_price is not null and v_price < 0 then
      raise exception 'El precio público tiene que ser un número no negativo.' using errcode = '22023';
    end if;
  end if;
  if "p_patch" ? 'public_price_note' and jsonb_typeof("p_patch" -> 'public_price_note') not in ('string', 'null') then
    raise exception 'La nota del precio tiene que ser un texto.' using errcode = '22023';
  end if;

  if "p_origin" = 'usa' then
    update "public"."vehicles" set
      "is_public" = case when "p_patch" ? 'is_public' then ("p_patch" ->> 'is_public')::boolean else "is_public" end,
      "public_highlight" = case when "p_patch" ? 'public_highlight' then ("p_patch" ->> 'public_highlight')::boolean else "public_highlight" end,
      "public_price_usd" = case when v_has_price then v_price else "public_price_usd" end,
      "public_price_note" = case when "p_patch" ? 'public_price_note' then "p_patch" ->> 'public_price_note' else "public_price_note" end,
      "updated_by" = v_uid,
      "updated_at" = now()
    where "id" = "p_id" and "deleted_at" is null;
  elsif "p_origin" = 'china' then
    update "public"."catalog_vehicles" set
      "is_public" = case when "p_patch" ? 'is_public' then ("p_patch" ->> 'is_public')::boolean else "is_public" end,
      "public_highlight" = case when "p_patch" ? 'public_highlight' then ("p_patch" ->> 'public_highlight')::boolean else "public_highlight" end,
      "public_price_usd" = case when v_has_price then v_price else "public_price_usd" end,
      "public_price_note" = case when "p_patch" ? 'public_price_note' then "p_patch" ->> 'public_price_note' else "public_price_note" end,
      "updated_by" = v_uid,
      "updated_at" = now()
    where "id" = "p_id" and "deleted_at" is null;
  else
    update "public"."office_vehicles" set
      "is_public" = case when "p_patch" ? 'is_public' then ("p_patch" ->> 'is_public')::boolean else "is_public" end,
      "public_highlight" = case when "p_patch" ? 'public_highlight' then ("p_patch" ->> 'public_highlight')::boolean else "public_highlight" end,
      "updated_by" = v_uid,
      "updated_at" = now()
    where "id" = "p_id" and "deleted_at" is null;
  end if;

  if found then
    return;
  end if;

  -- Cero filas: o no existe, o está en la papelera. Se distinguen para decirle
  -- a la persona qué hacer.
  if "p_origin" = 'usa' then
    select exists (select 1 from "public"."vehicles" where "id" = "p_id") into v_exists;
  elsif "p_origin" = 'china' then
    select exists (select 1 from "public"."catalog_vehicles" where "id" = "p_id") into v_exists;
  else
    select exists (select 1 from "public"."office_vehicles" where "id" = "p_id") into v_exists;
  end if;

  if v_exists then
    raise exception 'El vehículo está en la papelera: restauralo para poder publicarlo en el sitio.'
      using errcode = 'P0001', hint = 'en_papelera';
  end if;
  raise exception 'No se pudo guardar: la ficha ya no existe.'
    using errcode = 'P0002', hint = 'no_existe';
end;
$$;

ALTER FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") IS 'Publicar / despublicar / destacar un vehículo y fijar el override y la nota de su precio público, SIN abrir UPDATE sobre la fila entera. p_origin: usa (vehicles) | china (catalog_vehicles) | office (office_vehicles). p_patch: objeto jsonb con SÓLO las claves que cambian de is_public, public_highlight, public_price_usd, public_price_note (Oficina: sólo las dos primeras); una clave presente con null es una escritura. Gate: la clave vehicles.showcase.write (owner, admin, advisor) y cuenta no bloqueada. Un vehículo en la papelera se rechaza con HINT en_papelera; uno inexistente con HINT no_existe. No toca web_settings.show_* ni la marca de vitrina de las fases, ni ninguna otra columna. El precio público derivado lo escribe apply_vehicle_public_price.';

REVOKE ALL ON FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") FROM "anon";
GRANT ALL ON FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_vehicle_showcase"("p_origin" "text", "p_id" "uuid", "p_patch" "jsonb") TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. apply_vehicle_public_price: materializar el precio público calculado
-- -----------------------------------------------------------------------------
-- Escribe SÓLO las seis columnas public_price_from_usd, public_price_to_usd,
-- public_price_version_id, public_price_blue, public_price_official y
-- public_price_at. «Sin precio» es p_from = p_to = null, y deja las seis en NULL
-- (nunca 0, nunca una sola: es el contrato de docs/precio-publico.md §5.3). Con
-- precio, public_price_at es now(). Los cinco valores tienen DEFAULT NULL: «sin
-- precio» es llamarla sólo con el origen y el id (y así el cliente tipado no
-- pide un null que no puede escribir).
--
-- No actualiza updated_at/updated_by: es un valor derivado, no una edición de la
-- ficha (el UPDATE directo de TypeScript tampoco los tocaba).

CREATE OR REPLACE FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric DEFAULT NULL, "p_to" numeric DEFAULT NULL, "p_version_id" "uuid" DEFAULT NULL, "p_blue" numeric DEFAULT NULL, "p_official" numeric DEFAULT NULL) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_priced boolean := "p_from" is not null;
  v_at timestamptz;
  v_exists boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('vehicles.showcase.write') then
    raise exception 'No tenés permiso para publicar vehículos en el sitio.'
      using errcode = '42501';
  end if;

  if "p_origin" is null or "p_origin" not in ('usa', 'china', 'office') then
    raise exception 'Origen inválido: %.', coalesce("p_origin", 'null')
      using errcode = '22023';
  end if;

  if ("p_from" is null) <> ("p_to" is null) then
    raise exception 'El precio público lleva el desde y el hasta, o ninguno.' using errcode = '22023';
  end if;
  if v_priced and ("p_from" < 0 or "p_to" < "p_from") then
    raise exception 'El rango del precio público es inválido.' using errcode = '22023';
  end if;
  if v_priced and ("p_blue" is null or "p_official" is null or "p_blue" <= 0 or "p_official" <= 0) then
    raise exception 'Un precio público calculado lleva los dos tipos de cambio con que se calculó.' using errcode = '22023';
  end if;

  v_at := case when v_priced then now() else null end;

  if "p_origin" = 'usa' then
    update "public"."vehicles" set
      "public_price_from_usd" = "p_from",
      "public_price_to_usd" = "p_to",
      "public_price_version_id" = case when v_priced then "p_version_id" else null end,
      "public_price_blue" = case when v_priced then "p_blue" else null end,
      "public_price_official" = case when v_priced then "p_official" else null end,
      "public_price_at" = v_at
    where "id" = "p_id" and "deleted_at" is null;
  elsif "p_origin" = 'china' then
    update "public"."catalog_vehicles" set
      "public_price_from_usd" = "p_from",
      "public_price_to_usd" = "p_to",
      "public_price_version_id" = case when v_priced then "p_version_id" else null end,
      "public_price_blue" = case when v_priced then "p_blue" else null end,
      "public_price_official" = case when v_priced then "p_official" else null end,
      "public_price_at" = v_at
    where "id" = "p_id" and "deleted_at" is null;
  else
    update "public"."office_vehicles" set
      "public_price_from_usd" = "p_from",
      "public_price_to_usd" = "p_to",
      "public_price_version_id" = case when v_priced then "p_version_id" else null end,
      "public_price_blue" = case when v_priced then "p_blue" else null end,
      "public_price_official" = case when v_priced then "p_official" else null end,
      "public_price_at" = v_at
    where "id" = "p_id" and "deleted_at" is null;
  end if;

  if found then
    return;
  end if;

  if "p_origin" = 'usa' then
    select exists (select 1 from "public"."vehicles" where "id" = "p_id") into v_exists;
  elsif "p_origin" = 'china' then
    select exists (select 1 from "public"."catalog_vehicles" where "id" = "p_id") into v_exists;
  else
    select exists (select 1 from "public"."office_vehicles" where "id" = "p_id") into v_exists;
  end if;

  if v_exists then
    raise exception 'El vehículo está en la papelera: no se recalcula su precio público.'
      using errcode = 'P0001', hint = 'en_papelera';
  end if;
  raise exception 'No se pudo guardar: la ficha ya no existe.'
    using errcode = 'P0002', hint = 'no_existe';
end;
$$;

ALTER FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) IS 'Materializa el precio público YA CALCULADO por el motor de TypeScript (docs/precio-publico.md §5) en las seis columnas public_price_from_usd, _to_usd, _version_id, _blue, _official y _at de vehicles (usa), catalog_vehicles (china) u office_vehicles (office). p_from = p_to = null deja las seis en NULL («sin precio»). Existe porque la RLS de las tres tablas le devuelve cero filas a quien no es dueño de la ficha y el recálculo, con el cliente del usuario, fallaba sin error. Gate: vehicles.showcase.write y cuenta no bloqueada; un vehículo en la papelera se rechaza (HINT en_papelera). No recalcula nada: confía en los números que recibe, con el CHECK de par y de orden de la tabla más «no negativo».';

REVOKE ALL ON FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) FROM "anon";
GRANT ALL ON FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_vehicle_public_price"("p_origin" "text", "p_id" "uuid", "p_from" numeric, "p_to" numeric, "p_version_id" "uuid", "p_blue" numeric, "p_official" numeric) TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. La clave de permiso
-- -----------------------------------------------------------------------------
-- Nace en la misma migración que su punto de enforcement (las dos RPC de arriba).
-- Owner, admin y advisor por roles.key, idempotente.

INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'vehicles.showcase.write', 'vehicles', 'showcase', 'write',
    'Publicar en la vitrina del sitio',
    'Publicar o despublicar un vehículo (USA, China u Oficina) en el sitio público, marcarlo como destacado y fijar su precio público y la nota (pestaña «Vitrina» de la ficha). No da acceso a editar el resto de la ficha ni a los interruptores del sitio de Configuración.',
    'fn:set_vehicle_showcase, fn:apply_vehicle_public_price',
    300
  )
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'vehicles.showcase.write'),
  ('admin', 'vehicles.showcase.write'),
  ('advisor', 'vehicles.showcase.write')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

COMMIT;
