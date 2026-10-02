-- Migración FALSA: cada bloque viola a propósito una regla de anon-grants.ts.
-- No vive en supabase/migrations/ y nunca se aplica.

-- 1. tabla sin ningún REVOKE
CREATE TABLE "public"."sin_revoke_tabla" (id uuid PRIMARY KEY);
GRANT ALL ON TABLE "public"."sin_revoke_tabla" TO "authenticated";

-- 2. REVOKE solo de PUBLIC: no alcanza a anon (grant explícito por default privileges)
CREATE TABLE public.solo_public (id uuid PRIMARY KEY);
REVOKE ALL ON TABLE public.solo_public FROM PUBLIC;

-- 3. REVOKE antes del CREATE: no cuenta
REVOKE ALL ON TABLE public.revoke_antes FROM anon;
CREATE TABLE public.revoke_antes (id uuid PRIMARY KEY);

-- 4. tabla correcta (no debe aparecer)
CREATE TABLE public.cubierta_ok (id uuid PRIMARY KEY);
REVOKE ALL ON TABLE public.cubierta_ok FROM anon;

-- 5. REVOKE parcial: no se puede garantizar el resto
CREATE TABLE public.parcial (id uuid PRIMARY KEY);
REVOKE SELECT ON TABLE public.parcial FROM anon;

-- 6. tabla revocada y reabierta después
CREATE TABLE public.reabierta (id uuid PRIMARY KEY);
REVOKE ALL ON TABLE public.reabierta FROM anon;
GRANT SELECT ON TABLE public.reabierta TO anon;

-- 7. funciones
CREATE FUNCTION public.fn_sin_revoke(p uuid) RETURNS void
LANGUAGE sql AS $$ SELECT 1; REVOKE ALL ON TABLE x FROM anon; $$;

CREATE FUNCTION public.fn_solo_public(p uuid) RETURNS void
LANGUAGE sql AS $$ SELECT 1 $$;
REVOKE ALL ON FUNCTION public.fn_solo_public(uuid) FROM PUBLIC;

-- el REVOKE es de otra aridad (otra sobrecarga)
CREATE FUNCTION public.fn_otra_aridad(p uuid, q int) RETURNS void
LANGUAGE sql AS $$ SELECT 1 $$;
REVOKE ALL ON FUNCTION public.fn_otra_aridad(uuid) FROM anon;

-- un trigger no exige REVOKE (no debe aparecer)
CREATE FUNCTION public.trg_ok() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;

-- 8. políticas
CREATE POLICY "sin to" ON public.cubierta_ok FOR SELECT USING (true);
CREATE POLICY "to public" ON public.cubierta_ok FOR SELECT TO public USING (true);
CREATE POLICY "to anon y otro" ON public.cubierta_ok FOR SELECT TO authenticated, anon USING (true);
-- con TO correcto, y «anon» solo dentro del USING (no debe aparecer)
CREATE POLICY "ok" ON public.cubierta_ok FOR SELECT TO authenticated USING (note <> 'to anon');

-- 9. DDL dinámico que el análisis no sigue
DO $$
BEGIN
  EXECUTE 'CREATE TABLE public.dinamica (id int)';
END $$;
