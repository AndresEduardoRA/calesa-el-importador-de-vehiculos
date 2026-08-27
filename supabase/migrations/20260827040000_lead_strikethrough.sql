-- ── Tabla: lead_strikethroughs ──────────────────────────────────────────────
-- Calca lead_favorites exactamente: es privado por usuario, no un estado del
-- lead. Un asesor puede tachar un lead compartido y el otro asesor (o un
-- admin) no lo ve tachado, aunque vean el mismo lead.
CREATE TABLE IF NOT EXISTS "public"."lead_strikethroughs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."lead_strikethroughs" OWNER TO "postgres";

COMMENT ON TABLE "public"."lead_strikethroughs" IS 'Leads tachados/inactivados POR USUARIO. Privado: la RLS sólo deja ver las filas propias, así que tachar un lead compartido no lo tacha para el otro asesor ni para un admin. Mismo motivo que lead_favorites para no ser una columna leads.is_struck: los leads se comparten (lead_advisors), así que una columna sería un flag común a todos los que ven el lead. NO es mutuamente excluyente con lead_favorites — no hay regla de negocio entre ambos.';

COMMENT ON COLUMN "public"."lead_strikethroughs"."lead_id" IS 'ON DELETE CASCADE: borrar el lead se lleva el tachado. El borrado de leads es SUAVE (deleted_at), así que en la práctica esto sólo actúa en un borrado duro.';

COMMENT ON COLUMN "public"."lead_strikethroughs"."user_id" IS 'Dueño del tachado. Lo fija toggle_lead_strikethrough() con auth.uid(); la policy de INSERT impide escribir el de otro. Se guarda contra el usuario REAL: la cookie de perspectiva simulada nunca llega a auth.uid().';

ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_lead_id_user_id_key" UNIQUE ("lead_id", "user_id");

ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_pkey" PRIMARY KEY ("id");

CREATE INDEX "idx_lead_strike_lead" ON "public"."lead_strikethroughs" USING "btree" ("lead_id");

CREATE INDEX "idx_lead_strike_user" ON "public"."lead_strikethroughs" USING "btree" ("user_id");

ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;

ALTER TABLE "public"."lead_strikethroughs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lead_strikethroughs: eliminar propias" ON "public"."lead_strikethroughs" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));

CREATE POLICY "lead_strikethroughs: insertar propias" ON "public"."lead_strikethroughs" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));

CREATE POLICY "lead_strikethroughs: leer propias" ON "public"."lead_strikethroughs" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));

GRANT ALL ON TABLE "public"."lead_strikethroughs" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_strikethroughs" TO "service_role";

REVOKE REFERENCES ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE SELECT ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE INSERT ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE UPDATE ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE DELETE ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE TRUNCATE ON TABLE "public"."lead_strikethroughs" FROM "anon";
REVOKE TRIGGER ON TABLE "public"."lead_strikethroughs" FROM "anon";

-- ── RPC: toggle_lead_strikethrough ──────────────────────────────────────────
-- Calca toggle_lead_favorite: SECURITY DEFINER, valida acceso replicando
-- "leads: leer", resuelve auth.uid() del lado del servidor (inmune a la
-- perspectiva simulada), toggle en un solo viaje.
CREATE OR REPLACE FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_owner  uuid;
  v_exists boolean;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead no encontrado';
  END IF;

  IF NOT (
    public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
    OR v_owner = v_uid
    OR public.can_access_lead(p_lead_id)
  ) THEN
    RAISE EXCEPTION 'sin permiso para marcar este lead';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.lead_strikethroughs
    WHERE lead_id = p_lead_id AND user_id = v_uid
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.lead_strikethroughs
    WHERE lead_id = p_lead_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.lead_strikethroughs (lead_id, user_id)
    VALUES (p_lead_id, v_uid)
    ON CONFLICT (lead_id, user_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('struck', NOT v_exists);
END;
$$;

ALTER FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") IS 'Marca/desmarca el lead como tachado DEL LLAMANTE y devuelve {"struck": bool} con el estado resultante. SECURITY DEFINER: valida el acceso al lead replicando la policy "leads: leer" antes de tocar nada. auth.uid() se resuelve acá adentro, así que es inmune a la perspectiva simulada del switcher.';

REVOKE ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") TO "service_role";

-- ── leads_safe: exponer is_struck_by_me e is_favorite_by_me ────────────────
-- Mismo mecanismo que phone_visible: EXISTS correlacionado contra auth.uid().
-- Deja ordenar/filtrar por tachado sin una query aparte por card (ver
-- getLeadsList) y deja sembrar los botones de favorito/tachado sin el
-- self-fetch que hoy hace LeadFavoriteButton en el drawer.
CREATE OR REPLACE VIEW "public"."leads_safe" WITH ("security_invoker"='true') AS
 SELECT "id",
    "full_name",
    "public"."get_lead_phone"("id") AS "primary_phone",
    (EXISTS ( SELECT 1
           FROM "public"."lead_advisors" "la"
          WHERE (("la"."lead_id" = "l"."id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))) AS "phone_visible",
    "type",
    "address",
    "age",
    "notes",
    "created_by",
    "last_follow_up_at",
    "created_at",
    "updated_at",
    "creator_seq",
    "city",
    "country",
    "gender",
    "origin",
    (EXISTS ( SELECT 1
           FROM "public"."lead_strikethroughs" "st"
          WHERE (("st"."lead_id" = "l"."id") AND ("st"."user_id" = "auth"."uid"())))) AS "is_struck_by_me",
    (EXISTS ( SELECT 1
           FROM "public"."lead_favorites" "fv"
          WHERE (("fv"."lead_id" = "l"."id") AND ("fv"."user_id" = "auth"."uid"())))) AS "is_favorite_by_me"
   FROM "public"."leads" "l"
  WHERE ("deleted_at" IS NULL);

ALTER VIEW "public"."leads_safe" OWNER TO "postgres";
