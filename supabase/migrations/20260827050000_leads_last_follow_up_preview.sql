-- ── leads: columnas denormalizadas para el preview de la card ──────────────
ALTER TABLE "public"."leads"
  ADD COLUMN "last_follow_up_summary" "text",
  ADD COLUMN "last_follow_up_type" "public"."follow_up_type";

COMMENT ON COLUMN "public"."leads"."last_follow_up_summary" IS 'Resumen del seguimiento vigente más reciente (mismo criterio que last_follow_up_at). Lo mantiene update_last_follow_up() en el INSERT y resync_last_follow_up() si se edita el resumen del más reciente. Existe para que la card del listado y del tablero muestren "qué fue" sin una query por lead.';

COMMENT ON COLUMN "public"."leads"."last_follow_up_type" IS 'Tipo del seguimiento vigente más reciente. Ver last_follow_up_summary.';

-- Backfill: el follow-up vigente más reciente de cada lead con al menos uno.
WITH latest AS (
  SELECT DISTINCT ON (lead_id) lead_id, summary, type
  FROM public.follow_ups
  WHERE deleted_at IS NULL
  ORDER BY lead_id, happened_at DESC, created_at DESC
)
UPDATE public.leads l
SET last_follow_up_summary = latest.summary,
    last_follow_up_type = latest.type
FROM latest
WHERE latest.lead_id = l.id;

-- ── Trigger existente: también copia summary/type en el INSERT ─────────────
CREATE OR REPLACE FUNCTION "public"."update_last_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  update public.leads
  set last_follow_up_at = new.happened_at,
      last_follow_up_summary = new.summary,
      last_follow_up_type = new.type
  where id = new.lead_id
    and (last_follow_up_at is null or new.happened_at > last_follow_up_at);
  return new;
end;
$$;

-- ── Trigger nuevo: resincroniza si se edita el resumen del MÁS RECIENTE ────
-- happened_at no es editable desde updateFollowUp, pero summary/type sí. Sin
-- esto, editar el resumen del último seguimiento dejaría la card mostrando el
-- texto viejo hasta el próximo seguimiento nuevo.
CREATE OR REPLACE FUNCTION "public"."resync_last_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.deleted_at is null and new.happened_at = (
    select max(happened_at) from public.follow_ups
    where lead_id = new.lead_id and deleted_at is null
  ) then
    update public.leads
    set last_follow_up_summary = new.summary,
        last_follow_up_type = new.type
    where id = new.lead_id;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."resync_last_follow_up"() OWNER TO "postgres";

CREATE OR REPLACE TRIGGER "trg_follow_up_updated" AFTER UPDATE OF "summary", "type", "deleted_at" ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."resync_last_follow_up"();

REVOKE ALL ON FUNCTION "public"."resync_last_follow_up"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."resync_last_follow_up"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."resync_last_follow_up"() TO "service_role";

-- ── leads_safe: exponer las dos columnas nuevas ─────────────────────────────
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
          WHERE (("fv"."lead_id" = "l"."id") AND ("fv"."user_id" = "auth"."uid"())))) AS "is_favorite_by_me",
    "last_follow_up_summary",
    "last_follow_up_type"
   FROM "public"."leads" "l"
  WHERE ("deleted_at" IS NULL);

ALTER VIEW "public"."leads_safe" OWNER TO "postgres";
