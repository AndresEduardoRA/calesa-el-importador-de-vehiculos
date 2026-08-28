-- ── Paso 1: soltar los objetos que dependen del tipo de "origin" ───────────
-- search_leads() depende de leads_safe (RETURNS SETOF), y leads_safe hace
-- SELECT de "origin". CREATE OR REPLACE VIEW no permite cambiar el TIPO de
-- una columna existente (sólo agregar columnas al final, que es lo que
-- hicieron las dos migraciones anteriores sobre esta vista) — hace falta un
-- DROP real. Ningún otro objeto depende de leads_safe ni de search_leads.
DROP FUNCTION IF EXISTS "public"."search_leads"("p_q" "text", "p_limit" integer);
DROP VIEW IF EXISTS "public"."leads_safe";

-- ── Paso 2: tabla del catálogo ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "public"."lead_origins" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "key" "text" NOT NULL,
    "label" "text" NOT NULL,
    "color" "text" NOT NULL,
    "icon_name" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "lead_origins_key_key" UNIQUE ("key"),
    CONSTRAINT "lead_origins_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lead_origins_key_format_chk" CHECK (("key" ~ '^[a-z][a-z0-9_]*$'::"text")),
    CONSTRAINT "lead_origins_label_not_blank_chk" CHECK ((btrim("label") <> ''::"text")),
    -- Mismo formato que roles_color_format_chk (remote_schema.sql:6598): SOLO
    -- valida hex de 6 dígitos. La banda de legibilidad (rechazar casi-negro/
    -- casi-blanco) es responsabilidad del picker cliente, no de esta CHECK.
    CONSTRAINT "lead_origins_color_format_chk" CHECK (("color" ~ '^#[0-9a-fA-F]{6}$'::"text"))
);

ALTER TABLE "public"."lead_origins" OWNER TO "postgres";

COMMENT ON TABLE "public"."lead_origins" IS 'Catálogo gestionable de orígenes de lead (reemplaza el enum public.lead_origin, eliminado en esta misma migración). Gestiona admin/owner; cualquier autenticado lee. "key" es inmutable tras crearse (ver lead_origins_guard()); leads.origin referencia esta columna por FK ON DELETE RESTRICT.';
COMMENT ON COLUMN "public"."lead_origins"."key" IS 'Clave interna estable, la que queda escrita en leads.origin. Inmutable una vez creada (ver lead_origins_guard()). Formato ^[a-z][a-z0-9_]*$, igual que roles.key.';
COMMENT ON COLUMN "public"."lead_origins"."icon_name" IS 'Nombre dentro del registro de código LEAD_ORIGIN_ICONS (src/features/leads/lib/lead-origin-icons.ts). Un nombre que no está en el registro cae al ícono por defecto en vez de romper el render — no hay validación en BD de que exista en el registro (el registro puede crecer en código sin migración).';
COMMENT ON COLUMN "public"."lead_origins"."is_active" IS 'Archivado lógico. false = no se ofrece para leads nuevos ni reasignaciones, pero los leads que YA lo tienen lo conservan (label/color intactos, ver leads_safe). No confundir con borrado: borrar es DELETE real, bloqueado por FK si algún lead lo usa (ON DELETE RESTRICT).';

CREATE INDEX "idx_lead_origins_sort" ON "public"."lead_origins" USING "btree" ("sort_order");

ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");
ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");

CREATE OR REPLACE TRIGGER "trg_lead_origins_upd" BEFORE UPDATE ON "public"."lead_origins" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- ── Guardarraíl: key inmutable ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."lead_origins_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.key is distinct from old.key then
    raise exception
      'No se puede cambiar la clave interna de un origen de lead una vez creado (%). Se puede renombrar la etiqueta visible (label), pero no la clave.',
      old.key using errcode = '23514';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."lead_origins_guard"() OWNER TO "postgres";

CREATE OR REPLACE TRIGGER "trg_lead_origins_guard" BEFORE UPDATE ON "public"."lead_origins" FOR EACH ROW EXECUTE FUNCTION "public"."lead_origins_guard"();

ALTER TABLE "public"."lead_origins" ENABLE ROW LEVEL SECURITY;

-- Mismo patrón de dos políticas que catalog_categories / quote_depreciation_factors / ports.
CREATE POLICY "lead_origins: admin/owner gestionar" ON "public"."lead_origins" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "lead_origins: leer autenticado" ON "public"."lead_origins" FOR SELECT TO "authenticated" USING (true);

GRANT ALL ON TABLE "public"."lead_origins" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_origins" TO "service_role";

REVOKE REFERENCES ON TABLE "public"."lead_origins" FROM "anon";
REVOKE SELECT ON TABLE "public"."lead_origins" FROM "anon";
REVOKE INSERT ON TABLE "public"."lead_origins" FROM "anon";
REVOKE UPDATE ON TABLE "public"."lead_origins" FROM "anon";
REVOKE DELETE ON TABLE "public"."lead_origins" FROM "anon";
REVOKE TRUNCATE ON TABLE "public"."lead_origins" FROM "anon";
REVOKE TRIGGER ON TABLE "public"."lead_origins" FROM "anon";

-- ── Paso 3: seed — las 8 categorías actuales, mismo orden que el enum ──────
-- Backfill de leads.origin: CERO (ver Paso 4). Esto solo crea las filas del
-- catálogo. Dos colores nuevos porque los originales son ilegibles en modo
-- oscuro (el color se usa como texto/borde, no solo como relleno, ver
-- lead-origin-badge.tsx): TikTok #010101 -> #25F4EE (cian de marca), X
-- #000000 -> #536471 (gris secundario de marca). Ambos caen dentro de la
-- banda de luma [0.15, 0.90] que exige el picker (src/lib/utils.ts).
INSERT INTO "public"."lead_origins" ("key","label","color","icon_name","sort_order","is_active") VALUES
  ('facebook',     'Facebook',     '#1877f2', 'FaFacebook',      0, true),
  ('instagram',    'Instagram',    '#e1306c', 'FaInstagram',     1, true),
  ('tiktok',       'TikTok',       '#25F4EE', 'FaTiktok',        2, true),
  ('x',            'X',            '#536471', 'FaXTwitter',      3, true),
  ('whatsapp',     'WhatsApp',     '#25d366', 'FaWhatsapp',      4, true),
  ('youtube',      'YouTube',      '#ff0000', 'FaYoutube',       5, true),
  ('referido',     'Referido',     '#7c3aed', 'FaUserGroup',     6, true),
  ('paracaidista', 'Paracaidista', '#0891b2', 'FaPersonFalling', 7, true);

-- ── Paso 4: leads.origin enum -> text (preserva cada valor tal cual) ───────
ALTER TABLE "public"."leads"
  ALTER COLUMN "origin" TYPE "text" USING "origin"::"text";

COMMENT ON COLUMN "public"."leads"."origin" IS 'Clave de origen del lead (public.lead_origins.key). FK ON DELETE RESTRICT: un origen en uso no se puede borrar (solo archivar). NULL = sin especificar.';

-- ── Paso 5: FK contra la clave natural (no un uuid) ─────────────────────────
-- Se agrega DESPUÉS del seed del Paso 3: si algún valor de leads.origin no
-- tuviera fila correspondiente en lead_origins, esta ADD CONSTRAINT (que
-- valida TODAS las filas existentes) haría fallar la migración completa —
-- es la garantía real de que ningún lead queda con un origen inválido.
ALTER TABLE ONLY "public"."leads"
  ADD CONSTRAINT "leads_origin_fkey" FOREIGN KEY ("origin") REFERENCES "public"."lead_origins"("key") ON DELETE RESTRICT;

-- ── Paso 6: eliminar el enum (nunca se usó ALTER TYPE ADD VALUE) ────────────
-- No aplica la lección de 20260827020000/20260827020001 (ALTER TYPE ADD VALUE
-- en su propia transacción, sobre log_action): acá no se agrega ningún valor
-- al enum, se lo ELIMINA por completo a favor de una tabla. No hay una
-- segunda sentencia que consuma un valor nuevo del enum en esta transacción.
DROP TYPE "public"."lead_origin";

-- ── Paso 7: recrear leads_safe (idéntica a 20260827050000 + 3 columnas) ────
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
    "l"."last_follow_up_summary",
    "l"."last_follow_up_type",
    "lo"."label" AS "origin_label",
    "lo"."color" AS "origin_color",
    "lo"."icon_name" AS "origin_icon_name"
   FROM ("public"."leads" "l"
     LEFT JOIN "public"."lead_origins" "lo" ON (("lo"."key" = "l"."origin")))
  WHERE ("l"."deleted_at" IS NULL);

ALTER VIEW "public"."leads_safe" OWNER TO "postgres";

GRANT ALL ON TABLE "public"."leads_safe" TO "authenticated";
GRANT ALL ON TABLE "public"."leads_safe" TO "service_role";

-- ── Paso 8: recrear search_leads() (cuerpo sin cambios) ─────────────────────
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

-- ── Paso 9: create_lead() — validar contra la tabla, no la lista hardcodeada
CREATE OR REPLACE FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type", "p_address" "text" DEFAULT NULL::"text", "p_age" integer DEFAULT NULL::integer, "p_notes" "text" DEFAULT NULL::"text", "p_city" "text" DEFAULT NULL::"text", "p_country" "text" DEFAULT 'Bolivia'::"text", "p_gender" "text" DEFAULT NULL::"text", "p_origin" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_caller_p public.profiles;
  v_existing public.leads;
  v_new_lead public.leads;
begin
  if v_caller is null then raise exception 'No autenticado'; end if;
  select * into v_caller_p from public.profiles where id = v_caller;
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  -- Antes: lista de 8 valores hardcodeada. Ahora: existe Y está activo — un
  -- origen archivado no se ofrece para leads nuevos ni acá tampoco (defensa
  -- en profundidad: el picker ya no lo muestra, esto es lo que de verdad lo
  -- impide si alguien arma el request a mano).
  if p_origin is not null and not exists (
    select 1 from public.lead_origins where key = p_origin and is_active = true
  ) then
    raise exception 'Origen inválido: %', p_origin;
  end if;

  select * into v_existing from public.leads
   where primary_phone = p_primary_phone and deleted_at is null limit 1;
  if found then return public.notify_duplicate_lead_attempt(v_existing.id, v_caller); end if;

  begin
    insert into public.leads
      (full_name, primary_phone, type, address, age, notes, city, country, gender, origin, created_by)
    values
      (p_full_name, p_primary_phone, p_type, p_address, p_age, p_notes, p_city, p_country, p_gender,
       p_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true, 'lead', to_jsonb(v_new_lead));
end; $$;

ALTER FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") OWNER TO "postgres";
