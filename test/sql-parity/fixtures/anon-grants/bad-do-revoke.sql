-- REVOKE en un bucle DO con EXECUTE format: correcto al ejecutarse, indecidible
-- para un análisis estático. Debe fallar (el patrón de 20261002130000/140000).
CREATE OR REPLACE FUNCTION "public"."f_dinamica"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$ BEGIN NULL; END $$;

DO $$
declare
  v_sig text;
begin
  foreach v_sig in array array['public.f_dinamica(uuid)'] loop
    execute format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    execute format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
  end loop;
end;
$$;
