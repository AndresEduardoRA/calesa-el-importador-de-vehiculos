-- Dos funciones con el mismo nombre y aridad, tipos distintos: un REVOKE por
-- aridad no distingue cuál cubre. Debe fallar como indecidible.
CREATE FUNCTION public.f(a uuid) RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE FUNCTION public.f(a text) RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
REVOKE ALL ON FUNCTION public.f(uuid) FROM anon;
