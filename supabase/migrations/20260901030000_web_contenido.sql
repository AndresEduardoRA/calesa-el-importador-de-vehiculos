-- ═══════════════════════════════════════════════════════════════════════════
-- Contenido editorial y medición propia del sitio
-- ═══════════════════════════════════════════════════════════════════════════
-- El sitio tiene que ser útil ANTES de pedir nada. Alguien que está pensando
-- en importar un vehículo tiene diez preguntas concretas (cuánto cuesta
-- nacionalizar, qué es un título salvage, cuánto tarda, qué pasa si el auto
-- llega golpeado) y hoy las busca en foros. Contestarlas bien, en el sitio,
-- es lo que convierte una visita fría en una conversación — sin perseguir a
-- nadie con un pop-up.
--
-- Todo el contenido es gestionable desde el CRM. Nada hardcodeado en el
-- código de Next: quien escribe las guías es la empresa, no el programador.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. Guías ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "public"."web_articles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text" NOT NULL,
    "excerpt" "text",
    "body_md" "text" NOT NULL,
    "cover_url" "text",
    "category" "text" DEFAULT 'guia'::"text" NOT NULL,
    "reading_minutes" integer,
    "seo_title" "text",
    "seo_description" "text",
    "is_published" boolean DEFAULT false NOT NULL,
    "published_at" timestamp with time zone,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "author_id" "uuid",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_articles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_articles_slug_key" UNIQUE ("slug"),
    CONSTRAINT "web_articles_slug_format_chk" CHECK (("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::"text")),
    CONSTRAINT "web_articles_title_not_blank_chk" CHECK (("btrim"("title") <> ''::"text")),
    CONSTRAINT "web_articles_category_chk" CHECK (("category" = ANY (ARRAY['guia'::"text", 'proceso'::"text", 'costos'::"text", 'legal'::"text", 'noticia'::"text"]))),
    CONSTRAINT "web_articles_publicado_chk" CHECK (((NOT "is_published") OR ("published_at" IS NOT NULL)))
);

ALTER TABLE "public"."web_articles" OWNER TO "postgres";
COMMENT ON TABLE "public"."web_articles" IS 'Guías del sitio. body_md es Markdown, se renderiza en el servidor de Next. La categoría no es decorativa: ordena la biblioteca y define en qué momento del embudo aparece cada pieza (costos y proceso convierten, guía y legal educan).';

ALTER TABLE ONLY "public"."web_articles" ADD CONSTRAINT "web_articles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id");
ALTER TABLE ONLY "public"."web_articles" ADD CONSTRAINT "web_articles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");
ALTER TABLE ONLY "public"."web_articles" ADD CONSTRAINT "web_articles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");
CREATE INDEX IF NOT EXISTS "idx_web_articles_pub" ON "public"."web_articles" USING "btree" ("is_published", "published_at" DESC);
CREATE OR REPLACE TRIGGER "trg_web_articles_upd" BEFORE UPDATE ON "public"."web_articles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


-- ── 2. Preguntas frecuentes ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "public"."web_faqs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "question" "text" NOT NULL,
    "answer" "text" NOT NULL,
    "category" "text" DEFAULT 'general'::"text" NOT NULL,
    "is_published" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_faqs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_faqs_q_not_blank_chk" CHECK (("btrim"("question") <> ''::"text")),
    CONSTRAINT "web_faqs_category_chk" CHECK (("category" = ANY (ARRAY['general'::"text", 'usa'::"text", 'china'::"text", 'oficina'::"text", 'pagos'::"text", 'legal'::"text"])))
);

ALTER TABLE "public"."web_faqs" OWNER TO "postgres";
COMMENT ON TABLE "public"."web_faqs" IS 'Preguntas frecuentes por categoría. Se renderizan además como JSON-LD (schema.org/FAQPage) para que Google las muestre desplegadas — es tráfico gratis para consultas del tipo "cuánto cuesta importar un auto a Bolivia".';
CREATE OR REPLACE TRIGGER "trg_web_faqs_upd" BEFORE UPDATE ON "public"."web_faqs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


-- ── 3. Testimonios ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "public"."web_testimonials" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "client_name" "text" NOT NULL,
    "city" "text",
    "quote" "text" NOT NULL,
    "vehicle_label" "text",
    "photo_url" "text",
    "lead_id" "uuid",
    "is_published" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_testimonials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_testimonials_quote_not_blank_chk" CHECK (("btrim"("quote") <> ''::"text"))
);

ALTER TABLE "public"."web_testimonials" OWNER TO "postgres";
COMMENT ON TABLE "public"."web_testimonials" IS 'Testimonios reales de clientes. lead_id es opcional y sirve para poder rastrear de quién salió; is_published arranca en false porque publicar el nombre de un cliente exige su permiso — es dato personal, no material de marketing de libre disposición.';
ALTER TABLE ONLY "public"."web_testimonials" ADD CONSTRAINT "web_testimonials_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_testimonials" ADD CONSTRAINT "web_testimonials_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");
CREATE OR REPLACE TRIGGER "trg_web_testimonials_upd" BEFORE UPDATE ON "public"."web_testimonials" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


-- ── 4. Medición propia ──────────────────────────────────────────────────────
-- Analítica de primera parte, agregada y sin cookies de terceros. Es lo que
-- permite decir "de 400 visitas a la ficha del RAV4 salieron 12 contactos"
-- sin meter Google Analytics ni el píxel de Meta en el sitio.
CREATE TABLE IF NOT EXISTS "public"."web_events" (
    "id" bigint GENERATED BY DEFAULT AS IDENTITY NOT NULL,
    "visitor_token" "text",
    "event" "text" NOT NULL,
    "path" "text",
    "origen" "text",
    "ref_id" "uuid",
    "utm" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_events_event_chk" CHECK (("event" = ANY (ARRAY['page_view'::"text", 'vehiculo_view'::"text", 'contacto_click'::"text", 'guia_view'::"text", 'filtro_uso'::"text", 'asesor_view'::"text"]))),
    CONSTRAINT "web_events_visitor_chk" CHECK ((("visitor_token" IS NULL) OR ("visitor_token" ~ '^[A-Za-z0-9_-]{16,64}$'::"text")))
);

ALTER TABLE "public"."web_events" OWNER TO "postgres";
COMMENT ON TABLE "public"."web_events" IS 'Eventos del sitio, de primera parte. NO guarda IP, ni user agent, ni nada que identifique a una persona: solo el token anónimo del navegador. Es exactamente lo que declara la política de cookies, y esa coherencia es deliberada — la política describe lo que el código hace, no al revés.';
CREATE INDEX IF NOT EXISTS "idx_web_events_fecha" ON "public"."web_events" USING "btree" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_web_events_ref" ON "public"."web_events" USING "btree" ("event", "ref_id");

CREATE OR REPLACE FUNCTION "web"."registrar_evento"(
    "p_visitor_token" "text", "p_event" "text", "p_path" "text" DEFAULT NULL,
    "p_origen" "text" DEFAULT NULL, "p_ref_id" "uuid" DEFAULT NULL, "p_utm" "jsonb" DEFAULT '{}'::"jsonb"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if p_visitor_token is not null and p_visitor_token !~ '^[A-Za-z0-9_-]{16,64}$' then
    return;  -- se descarta en silencio: un evento de medición no rompe una página
  end if;
  if p_event not in ('page_view','vehiculo_view','contacto_click','guia_view','filtro_uso','asesor_view') then
    return;
  end if;
  insert into public.web_events ("visitor_token","event","path","origen","ref_id","utm")
  values (p_visitor_token, p_event, left(coalesce(p_path,''), 300), p_origen, p_ref_id, coalesce(p_utm,'{}'::jsonb));
end;
$$;

ALTER FUNCTION "web"."registrar_evento"("text","text","text","text","uuid","jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "web"."registrar_evento"("text","text","text","text","uuid","jsonb") IS 'Registra un evento de medición. Descarta en silencio lo inválido en vez de lanzar: si la analítica falla, la página igual funciona. Esa es la jerarquía correcta.';

-- Embudo listo para el dashboard del dueño
CREATE OR REPLACE VIEW "public"."web_funnel_diario" WITH ("security_invoker"='true') AS
 SELECT
    ("e"."created_at" AT TIME ZONE 'America/La_Paz')::"date"                        AS "dia",
    "count"(*) FILTER (WHERE "e"."event" = 'page_view')                             AS "visitas",
    "count"(DISTINCT "e"."visitor_token")                                           AS "visitantes",
    "count"(*) FILTER (WHERE "e"."event" = 'vehiculo_view')                         AS "fichas_vistas",
    "count"(*) FILTER (WHERE "e"."event" = 'guia_view')                             AS "guias_leidas",
    "count"(*) FILTER (WHERE "e"."event" = 'contacto_click')                        AS "clics_contacto"
   FROM "public"."web_events" "e"
  GROUP BY 1;

COMMENT ON VIEW "public"."web_funnel_diario" IS 'Embudo por día en hora de Bolivia. Agrupar en America/La_Paz y no en UTC importa: en UTC-4 un día "cierra" a las 20:00 hora local y los números de la tarde se van al día siguiente.';


-- ── 5. Vistas públicas del contenido ────────────────────────────────────────
CREATE OR REPLACE VIEW "web"."guias" AS
 SELECT "a"."slug", "a"."title" AS "titulo", "a"."excerpt" AS "resumen", "a"."body_md" AS "cuerpo",
        "a"."cover_url" AS "portada", "a"."category" AS "categoria",
        "a"."reading_minutes" AS "minutos", "a"."seo_title", "a"."seo_description",
        "a"."published_at" AS "publicado_en", "a"."sort_order" AS "orden",
        "p"."full_name" AS "autor", "p"."avatar_url" AS "autor_avatar", "p"."handle" AS "autor_handle"
   FROM ("public"."web_articles" "a"
     LEFT JOIN "public"."profiles" "p" ON (("p"."id" = "a"."author_id")))
  WHERE "a"."is_published";

CREATE OR REPLACE VIEW "web"."faqs" AS
 SELECT "f"."question" AS "pregunta", "f"."answer" AS "respuesta",
        "f"."category" AS "categoria", "f"."sort_order" AS "orden"
   FROM "public"."web_faqs" "f"
  WHERE "f"."is_published";

CREATE OR REPLACE VIEW "web"."testimonios" AS
 SELECT "t"."client_name" AS "cliente", "t"."city" AS "ciudad", "t"."quote" AS "texto",
        "t"."vehicle_label" AS "vehiculo", "t"."photo_url" AS "foto", "t"."sort_order" AS "orden"
   FROM "public"."web_testimonials" "t"
  WHERE "t"."is_published";

GRANT SELECT ON "web"."guias" TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."faqs" TO "anon", "authenticated", "service_role";
GRANT SELECT ON "web"."testimonios" TO "anon", "authenticated", "service_role";

REVOKE ALL ON FUNCTION "web"."registrar_evento"("text","text","text","text","uuid","jsonb") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "web"."registrar_evento"("text","text","text","text","uuid","jsonb") TO "anon", "authenticated", "service_role";


-- ── 6. RLS ──────────────────────────────────────────────────────────────────
ALTER TABLE "public"."web_articles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."web_faqs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."web_testimonials" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."web_events" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "web_articles: admin/owner gestionar" ON "public"."web_articles" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));
CREATE POLICY "web_articles: leer autenticado" ON "public"."web_articles" FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "web_faqs: admin/owner gestionar" ON "public"."web_faqs" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));
CREATE POLICY "web_faqs: leer autenticado" ON "public"."web_faqs" FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "web_testimonials: admin/owner gestionar" ON "public"."web_testimonials" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));
CREATE POLICY "web_testimonials: leer autenticado" ON "public"."web_testimonials" FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "web_events: leer admin/owner" ON "public"."web_events" FOR SELECT TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."web_articles" TO "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."web_faqs" TO "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."web_testimonials" TO "authenticated";
GRANT SELECT ON TABLE "public"."web_events" TO "authenticated";
GRANT SELECT ON TABLE "public"."web_funnel_diario" TO "authenticated";
GRANT ALL ON TABLE "public"."web_articles", "public"."web_faqs", "public"."web_testimonials", "public"."web_events" TO "service_role";
REVOKE ALL ON TABLE "public"."web_articles" FROM "anon";
REVOKE ALL ON TABLE "public"."web_faqs" FROM "anon";
REVOKE ALL ON TABLE "public"."web_testimonials" FROM "anon";
REVOKE ALL ON TABLE "public"."web_events" FROM "anon";


-- ── 7. Semilla de preguntas frecuentes ──────────────────────────────────────
-- Son las preguntas que un cliente hace por WhatsApp antes de decidirse.
-- Contestarlas en el sitio hace dos cosas: le ahorra media hora al asesor y
-- posiciona la página en las búsquedas donde el cliente todavía no sabe a
-- quién comprarle.
INSERT INTO "public"."web_faqs" ("question","answer","category","sort_order") VALUES
('¿Cuánto tarda importar un vehículo desde Estados Unidos?',
 'Entre 8 y 12 semanas desde que se gana la subasta hasta que el vehículo está nacionalizado y listo para circular. El tramo más variable es el marítimo hasta Iquique y el turno de aduana. En el portal del cliente usted ve en qué fase está el suyo, en todo momento.',
 'usa', 1),
('¿El precio que veo en la ficha es el precio final?',
 'No. En los vehículos de subasta el precio del remate se define recién el día de la puja. Lo que sí le damos antes es una cotización cerrada con todo incluido —transporte, flete, impuestos, trámites y nuestro servicio— para que sepa cuánto va a pagar puesto en Bolivia antes de comprometerse.',
 'usa', 2),
('¿Qué significa que un vehículo tenga título salvage?',
 'Que la aseguradora en Estados Unidos lo declaró pérdida total, casi siempre por un choque o por granizo. No quiere decir que sea irrecuperable: buena parte del parque importado en Bolivia entra así y queda impecable después de chapería. Lo importante es leer el daño declarado, ver las fotos y decidir con información. Su asesor le dice cuáles conviene y cuáles no.',
 'usa', 3),
('¿Cuánto cuesta nacionalizar un vehículo en Bolivia?',
 'Depende del valor CIF, del año, del tipo de vehículo y de la cilindrada. Los tributos principales son el Gravamen Arancelario, el IVA y, según el caso, el ICE, más los gastos de despacho. En la cotización se lo desglosamos línea por línea: no hay un número escondido al final.',
 'legal', 4),
('¿Puedo importar un vehículo de cualquier año?',
 'No. La normativa boliviana limita la antigüedad de los vehículos importados y prohíbe algunos tipos. Antes de que usted ponga un peso, verificamos que el vehículo que le gustó sea importable. Es lo primero que revisamos.',
 'legal', 5),
('¿Qué diferencia hay entre los vehículos de Estados Unidos, los de China y los que están en oficina?',
 'Los de Estados Unidos se compran en subasta: mejor precio, más variedad, y una espera de dos a tres meses. Los de China son unidades nuevas que traemos por contenedor, con garantía de fábrica. Los que están en oficina ya están en Bolivia, nacionalizados y con papeles al día: los ve, los maneja y se los lleva.',
 'general', 6),
('¿Cómo sé en qué anda mi vehículo?',
 'Su asesor le entrega un acceso al portal del cliente. Con ese código usted ve la fase en la que está, dónde se encuentra, los documentos del proceso y los pagos registrados. Sin llamar a nadie y a cualquier hora.',
 'general', 7),
('¿Cómo se paga?',
 'Por etapas, no todo al principio. Se paga la participación en la subasta, después el vehículo ganado y finalmente los gastos de importación y nacionalización. Cada pago que usted hace queda registrado y visible en su portal. No cobramos nada por el sitio web ni por WhatsApp: todo pago se coordina con su asesor.',
 'pagos', 8),
('¿Qué pasa si pierdo la subasta?',
 'No pasa nada malo: se busca otra unidad. La garantía de participación no se pierde, queda para la próxima puja. Justamente por eso conviene ir con dos o tres opciones en mente en vez de enamorarse de un solo lote.',
 'usa', 9),
('¿Trabajan en todo el país?',
 'Sí. Coordinamos la entrega en el departamento que le quede cómodo. Su asesor le explica cómo funciona en su caso antes de que decida.',
 'general', 10)
ON CONFLICT DO NOTHING;
