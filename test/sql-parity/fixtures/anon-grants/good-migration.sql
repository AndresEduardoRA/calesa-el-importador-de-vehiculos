-- Migración FALSA pero correcta: el analizador no debe dar nada.
CREATE TABLE "public"."t1" (id uuid PRIMARY KEY);
CREATE POLICY "t1: leer" ON "public"."t1" FOR SELECT TO "authenticated" USING (true);
GRANT SELECT ON TABLE "public"."t1" TO "authenticated";
REVOKE ALL ON TABLE "public"."t1" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."t1" FROM "anon";

CREATE OR REPLACE FUNCTION "public"."f1"("p_id" "uuid", "p_n" integer DEFAULT 1)
RETURNS void LANGUAGE sql AS $$ SELECT 1; $$;
REVOKE ALL ON FUNCTION "public"."f1"("p_id" "uuid", "p_n" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."f1"("p_id" "uuid", "p_n" integer) TO "authenticated";

CREATE FUNCTION public.f_trg() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;

-- tablas varias en un solo REVOKE
CREATE TABLE public.t2 (id int);
CREATE TABLE public.t3 (id int);
REVOKE ALL ON TABLE public.t2, public.t3 FROM anon;
