-- Suma `creator_seq` como criterio de búsqueda en search_leads().
--
-- Qué hace: agrega una tercera condición al OR existente (full_name, city)
-- para matchear por el número secuencial del lead (`creator_seq`, mostrado en
-- la UI como "#N"). Acepta el término con o sin el prefijo "#".
--
-- Qué asume: p_q puede no ser numérico (búsqueda normal por nombre/ciudad),
-- por eso el cast a integer va guardado detrás de un chequeo con regex — la
-- función es LANGUAGE sql (no plpgsql), así que un cast fallido no se puede
-- atrapar con EXCEPTION.
--
-- Fuera de alcance: creator_seq no es único globalmente (es secuencial por
-- created_by, ver índice único idx_leads_creator_seq en (created_by,
-- creator_seq)), así que un mismo número puede devolver leads de distintos
-- asesores. El ámbito de asesor ya se filtra en TypeScript después del RPC
-- (src/features/leads/queries/leads-list.ts), igual que para el resto de
-- resultados de este buscador — no se toca acá.

CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $$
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
$$;
