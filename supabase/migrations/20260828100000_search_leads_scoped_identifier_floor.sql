-- search_leads_scoped: el piso de 3 caracteres no debe tapar el
-- identificador exacto.
--
-- Motivo: de las 6 funciones de búsqueda, search_leads_scoped es la única
-- con piso de longitud (20260828080000, por costo — sin piso el índice
-- trigram no se usa, docs/buscador-global.md §8.4). El WHERE original tenía
-- la rama de identificador exacto (`#312` → creator_seq, igualdad, nunca
-- prefijo) ANIDADA dentro del AND que exige char_length(p.raw) >= 3:
--
--   where char_length(p.raw) >= 3
--     and ( <full_name like> or <city like> or <identificador exacto> )
--
-- así que un identificador de un solo dígito (`#1`..`#9`, 2 caracteres con
-- el `#`) nunca llegaba a evaluarse — quedaba permanentemente fuera del
-- buscador global aunque el bypass del lado TypeScript
-- (`isExactIdentifier` en `features/buscador/lib/search-term.ts`, este
-- mismo cambio) dejara pasar el término. `search_leads` (sin `_scoped`, sin
-- piso) nunca tuvo este bug.
--
-- El piso existe por costo, no por seguridad (§8.2: "no es solo costo... un
-- término de 1-2 caracteres ES la herramienta de enumeración" — pero esa
-- razón aplica al LIKE de texto libre, no a una igualdad exacta sobre
-- creator_seq, que no hace seq scan y no sirve para barrer nombres). Por
-- eso la rama de identificador se saca de abajo del piso, no se le baja el
-- piso a las otras dos.
--
-- Cuidado de precedencia (el mismo tipo de bug que el repo ya documentó
-- como incidente real, docs/buscador-global.md §2.4): en SQL "A or B and C"
-- es "A or (B and C)", no "(A or B) and C". El WHERE original evitaba el
-- problema porque el piso y el AND de p_own_only ya estaban en el nivel
-- correcto; al mover el piso ADENTRO de la disyunción de texto libre, hace
-- falta agrupar esa disyunción completa (texto-con-piso OR identificador)
-- con paréntesis explícitos ANTES del AND de p_own_only — si no,
-- "identificador" quedaría fuera del alcance del AND y el ámbito del
-- asesor simulado dejaría de aplicarle a esa rama. Ver las aserciones BG
-- nuevas en scripts/leak-guardrails-smoke.sql que verifican exactamente
-- esto (un asesor sin acceso no ve un lead ajeno por su identificador).
--
-- Mismo alcance, misma firma, mismo orden, mismo límite. No cambia el
-- RETURNS TABLE, así que CREATE OR REPLACE alcanza (no hace falta el
-- DROP + CREATE que sí necesitó 20260828090000 para agregar una columna).

CREATE OR REPLACE FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean DEFAULT true, "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "full_name" "text", "city" "text", "creator_seq" integer, "origin_label" "text", "origin_color" "text", "origin_icon_name" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    l."id",
    l."full_name",
    l."city",
    l."creator_seq",
    l."origin_label",
    l."origin_color",
    l."origin_icon_name"
  from public.leads_safe l, params p
  where (
      (
        -- Piso de 3 caracteres para texto libre: sin esto el índice trigram
        -- no se usa (docs/buscador-global.md §8.4). No aplica a la rama de
        -- identificador de abajo, que busca por igualdad y no paga ese costo.
        char_length(p.raw) >= 3
        and (
          public.f_unaccent(lower(l."full_name"))            like '%' || p.q || '%' escape '\'
          or public.f_unaccent(lower(coalesce(l."city",''))) like '%' || p.q || '%' escape '\'
        )
      )
      or (
        -- Identificador: igualdad exacta, nunca prefijo, sin piso de
        -- longitud (permite `#1`..`#9`). No relajar a LIKE.
        p.raw ~ '^#?[0-9]+$'
        and l."creator_seq" = ltrim(p.raw, '#')::integer
      )
    )
    -- El ámbito del asesor simulado, como PREDICADO y no como filtro posterior:
    -- así "hasta 5" significa siempre lo mismo (docs/buscador-global.md §8.1).
    -- Paréntesis exteriores arriba: sin ellos este AND solo alcanzaría a la
    -- rama de identificador por precedencia, no a la de texto libre.
    and (
      not coalesce(p_own_only, true)
      or l."created_by" = auth.uid()
      or exists (
        select 1
        from public.lead_advisors la
        where la.lead_id = l."id"
          and la.advisor_id = auth.uid()
          and la.revoked_at is null
      )
    )
  order by l."full_name"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;
