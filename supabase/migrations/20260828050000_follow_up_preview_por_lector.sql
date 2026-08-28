-- ═══════════════════════════════════════════════════════════════════════════
-- F2 (docs/buscador-global.md §11) — leads.last_follow_up_summary publicaba
-- seguimientos privados. Se elimina la COPIA.
--
-- El problema: follow_ups.visibility tiene default 'private' y su policy exige
-- (advisor_id = auth.uid() OR visibility = 'public' OR admin/owner). Los
-- triggers update_last_follow_up() y resync_last_follow_up() —los dos
-- SECURITY DEFINER— copiaban summary y type del más reciente a leads SIN mirar
-- visibility, y leads_safe se los mostraba a cualquier co-asesor. Escenario
-- real: A comparte un lead con B, A escribe una nota privada, B no puede leer
-- la fila de follow_ups pero ve el texto entero en la card del listado y del
-- tablero.
--
-- ── LA DECISIÓN, Y POR QUÉ NO LAS DOS DEL DOCUMENTO ────────────────────────
--
-- (b) literal —guardar también visibility y autor en leads, y que leads_safe
-- resuelva por lector— NO cierra la fuga: `GRANT ALL ON TABLE public.leads TO
-- authenticated` deja leer el texto crudo con
-- `GET /rest/v1/leads?select=last_follow_up_summary` a cualquier co-asesor que
-- pase "leads: leer". Y no se puede tapar con un REVOKE por columna, porque
-- leads_safe es security_invoker: la vista lee con los privilegios del
-- llamante y el REVOKE la rompería a ella también. Gatear en la vista sólo
-- esconde el dato de los consumidores de la vista.
--
-- (a) —que el trigger copie sólo lo público— sí cierra la fuga, pero con
-- default 'private' la card queda en blanco casi siempre, incluso para el
-- autor de su propia nota: vacía la funcionalidad que la columna existe para
-- dar.
--
-- Lo que se hace: NO HAY COPIA. leads_safe expone las dos columnas como
-- subconsulta correlacionada al seguimiento vigente más reciente y, como la
-- vista es security_invoker, la policy "follow_ups: leer" se evalúa POR
-- LECTOR: el autor ve la suya aunque sea privada, un co-asesor ve la última
-- pública, admin/owner ven todas. Una sola definición de quién ve un
-- seguimiento, la de su propia tabla.
--
-- Es la categoría "correlacionada" de §8.6 — la misma que ya usan
-- phone_visible, is_favorite_by_me e is_struck_by_me en esta vista: se
-- recalcula por lector, así que no puede desincronizarse ni perder la regla de
-- su origen.
--
-- ── EL BUG DE 20260828020000 DESAPARECE EN VEZ DE ARREGLARSE ───────────────
-- Borrar suave el seguimiento más reciente ya no necesita recalcular nada: la
-- próxima lectura devuelve el siguiente visible. Por eso el trigger de
-- resincronización se elimina entero.
--
-- ── LIMPIEZA DE LO YA ESCRITO ─────────────────────────────────────────────
-- Los datos privados que los triggers ya copiaron no se "limpian": las
-- columnas se DROPean. No queda dónde leerlos.
--
-- last_follow_up_at SE QUEDA en leads: lo necesitan el filtro de inactividad
-- del listado y acquire_inactive_lead(). Y como ya expone incondicionalmente
-- que hubo actividad y cuándo, mostrar el último público en vez del privado no
-- abre ningún canal nuevo de existencia.
--
-- No se afloja ninguna RLS.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Paso 1: soltar lo que depende de las columnas ───────────────────────────
-- search_leads() depende de leads_safe (RETURNS SETOF) y leads_safe hace
-- SELECT de las dos columnas. Mismo baile que 20260828010000.
DROP FUNCTION IF EXISTS "public"."search_leads"("p_q" "text", "p_limit" integer);
DROP VIEW IF EXISTS "public"."leads_safe";

-- ── Paso 2: el trigger de INSERT vuelve a mantener sólo la fecha ────────────
CREATE OR REPLACE FUNCTION "public"."update_last_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  update public.leads
  set last_follow_up_at = new.happened_at
  where id = new.lead_id
    and (last_follow_up_at is null or new.happened_at > last_follow_up_at);
  return new;
end;
$$;

ALTER FUNCTION "public"."update_last_follow_up"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_last_follow_up"() IS
'Trigger AFTER INSERT sobre follow_ups: adelanta leads.last_follow_up_at si el seguimiento nuevo es posterior al ultimo registrado. Desde 20260828050000 NO copia summary ni type: eso era una copia hecha por un DEFINER que perdia la regla de visibility de su tabla de origen (F2). El preview lo resuelve leads_safe por lector.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Un trigger DEFINER no devuelve nada al llamante, pero puede ESCRIBIR en un lugar mas visible que el origen — que es la misma fuga por la otra punta, y es exactamente lo que paso acá. Regla derivada: un trigger DEFINER no denormaliza un campo cuya visibilidad depende de una policy.';

-- ── Paso 3: eliminar la resincronización ────────────────────────────────────
-- Su único trabajo era mantener dos columnas que dejan de existir.
DROP TRIGGER IF EXISTS "trg_follow_up_updated" ON "public"."follow_ups";
DROP FUNCTION IF EXISTS "public"."resync_last_follow_up"();

-- ── Paso 4: las columnas se van ─────────────────────────────────────────────
ALTER TABLE "public"."leads"
  DROP COLUMN "last_follow_up_summary",
  DROP COLUMN "last_follow_up_type";

-- ── Paso 5: índice para la subconsulta por lector ───────────────────────────
-- Hoy existen idx_fu_lead (lead_id) e idx_fu_happened (happened_at) por
-- separado; ninguno sirve para "el más reciente DE ESTE lead".
CREATE INDEX IF NOT EXISTS "idx_fu_lead_recent"
  ON "public"."follow_ups" USING "btree" ("lead_id", "happened_at" DESC, "created_at" DESC)
  WHERE ("deleted_at" IS NULL);

-- ── Paso 6: recrear leads_safe ──────────────────────────────────────────────
-- Idéntica a la de 20260828010000, salvo que last_follow_up_summary y
-- last_follow_up_type pasan de columna de leads a subconsulta correlacionada.
-- Mismo nombre, mismo tipo y misma posición: ningún consumidor cambia.
CREATE VIEW "public"."leads_safe" WITH ("security_invoker"='true') AS
 SELECT "l"."id",
    "l"."full_name",
    "public"."get_lead_phone"("l"."id") AS "primary_phone",
    (EXISTS ( SELECT 1
           FROM "public"."lead_advisors" "la"
          WHERE (("la"."lead_id" = "l"."id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))) AS "phone_visible",
    "l"."type",
    "l"."address",
    "l"."age",
    "l"."notes",
    "l"."created_by",
    "l"."last_follow_up_at",
    "l"."created_at",
    "l"."updated_at",
    "l"."creator_seq",
    "l"."city",
    "l"."country",
    "l"."gender",
    "l"."origin",
    (EXISTS ( SELECT 1
           FROM "public"."lead_strikethroughs" "st"
          WHERE (("st"."lead_id" = "l"."id") AND ("st"."user_id" = "auth"."uid"())))) AS "is_struck_by_me",
    (EXISTS ( SELECT 1
           FROM "public"."lead_favorites" "fv"
          WHERE (("fv"."lead_id" = "l"."id") AND ("fv"."user_id" = "auth"."uid"())))) AS "is_favorite_by_me",
    ( SELECT "f"."summary"
           FROM "public"."follow_ups" "f"
          WHERE (("f"."lead_id" = "l"."id") AND ("f"."deleted_at" IS NULL))
          ORDER BY "f"."happened_at" DESC, "f"."created_at" DESC
         LIMIT 1) AS "last_follow_up_summary",
    ( SELECT "f"."type"
           FROM "public"."follow_ups" "f"
          WHERE (("f"."lead_id" = "l"."id") AND ("f"."deleted_at" IS NULL))
          ORDER BY "f"."happened_at" DESC, "f"."created_at" DESC
         LIMIT 1) AS "last_follow_up_type",
    "lo"."label" AS "origin_label",
    "lo"."color" AS "origin_color",
    "lo"."icon_name" AS "origin_icon_name"
   FROM ("public"."leads" "l"
     LEFT JOIN "public"."lead_origins" "lo" ON (("lo"."key" = "l"."origin")))
  WHERE ("l"."deleted_at" IS NULL);

ALTER VIEW "public"."leads_safe" OWNER TO "postgres";

GRANT ALL ON TABLE "public"."leads_safe" TO "authenticated";
GRANT ALL ON TABLE "public"."leads_safe" TO "service_role";

COMMENT ON VIEW "public"."leads_safe" IS
'Proyeccion de leads para la app: enmascara el telefono con get_lead_phone(), filtra los borrados y agrega las columnas derivadas de la card. security_invoker: la RLS de leads ("leads: leer") se evalua con la identidad del que consulta.

Todas las columnas derivadas son CORRELACIONADAS, no copias: phone_visible, is_struck_by_me e is_favorite_by_me contra auth.uid(); last_follow_up_summary y last_follow_up_type contra follow_ups, cuya policy "follow_ups: leer" se aplica dentro de la subconsulta porque la vista es security_invoker. Consecuencia buscada (F2, 20260828050000): cada lector ve el ultimo seguimiento que de verdad puede leer — el autor el suyo aunque sea privado, un co-asesor el ultimo publico, admin/owner todos. No hay una segunda definicion de quien ve un seguimiento, y no hay nada que recalcular cuando uno se borra.

Regla general para cualquier denormalizacion futura sobre esta vista: una columna correlacionada conserva la regla de su origen; una columna copiada por un trigger SECURITY DEFINER la pierde.';

-- ── Paso 7: recrear search_leads() (cuerpo sin cambios) ─────────────────────
-- El escapado de comodines va aparte, en 20260828060000.
CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $_$
  select *
  from public.leads_safe
  where p_q is not null and btrim(p_q) <> ''
    and (
      public.f_unaccent(lower("full_name"))            like '%' || public.f_unaccent(lower(p_q)) || '%'
      or public.f_unaccent(lower(coalesce("city",''))) like '%' || public.f_unaccent(lower(p_q)) || '%'
      or (
        btrim(p_q) ~ '^#?[0-9]+$'
        and "creator_seq" = ltrim(btrim(p_q), '#')::integer
      )
    )
  order by "full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$_$;

ALTER FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "service_role";
