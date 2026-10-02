-- Reemplazo de una función que ya existía: las ACL se conservan, pero la red
-- exige igual su REVOKE a anon en el mismo archivo (no ve la migración original).
CREATE OR REPLACE FUNCTION "public"."ya_existia"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$ BEGIN NULL; END $$;
REVOKE ALL ON FUNCTION "public"."ya_existia"("uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ya_existia"("uuid") TO "authenticated";
