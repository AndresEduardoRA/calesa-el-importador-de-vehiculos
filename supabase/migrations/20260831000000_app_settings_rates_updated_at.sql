ALTER TABLE "public"."app_settings"
  ADD COLUMN "rates_updated_at" timestamp with time zone;

COMMENT ON COLUMN "public"."app_settings"."rates_updated_at" IS
  'Última vez que quote_blue_dollar u quote_official_dollar cambiaron de valor real (IS DISTINCT FROM). Mantenida por trg_app_settings_rates_updated_at, no por update_quote_constants. NULL = sin cambios registrados desde que se agregó la columna (no hacer backfill).';

CREATE OR REPLACE FUNCTION "public"."set_rates_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if new.quote_blue_dollar is distinct from old.quote_blue_dollar
     or new.quote_official_dollar is distinct from old.quote_official_dollar then
    new.rates_updated_at = now();
  end if;
  return new;
end;
$$;

CREATE OR REPLACE TRIGGER "trg_app_settings_rates_updated_at"
  BEFORE UPDATE ON "public"."app_settings"
  FOR EACH ROW EXECUTE FUNCTION "public"."set_rates_updated_at"();
