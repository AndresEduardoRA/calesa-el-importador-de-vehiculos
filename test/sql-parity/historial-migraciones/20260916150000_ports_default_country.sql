-- =============================================================================
-- 20260916150000 — `ports_default_country`: capa global del país predeterminado
-- de Configuración › Puertos.
-- -----------------------------------------------------------------------------
-- Guarda el valor tal cual de `ports.country` (texto libre, no un código ISO
-- ni una FK: `ports.country` tampoco lo es) que se abre primero cuando nadie
-- pidió otro con `?pais=` ni tiene la cookie personal puesta. La precedencia y
-- el fallback ("si el país guardado se quedó sin puertos, cae al primer país
-- con puertos") se resuelven en el Server Component de la pantalla, no acá.
--
-- `text` nullable, sin default y sin constraint: un enum obligaría a decidir
-- de antemano qué países existen, y una FK obligaría a inventar una tabla de
-- países sólo para esto — ninguna de las dos hace falta porque `ports.country`
-- mismo es texto libre (docs/rediseno/puertos-plan.md §3.a).
--
-- SIN POLICY NUEVA. `"app_settings: leer autenticado"` y
-- `"app_settings: owner editar"` ya cubren SELECT y UPDATE de esta columna
-- como de cualquier otra de la fila — la segunda deja la escritura en manos
-- del dueño, que es la regla que pide la especificación (§2.c).
-- =============================================================================

ALTER TABLE "public"."app_settings"
  ADD COLUMN "ports_default_country" "text";

COMMENT ON COLUMN "public"."app_settings"."ports_default_country" IS 'País predeterminado global de Configuración > Puertos: el valor de ports.country con el que arranca la pantalla cuando nadie pidió otro (?pais= o cookie personal). Texto libre, igual que ports.country — no un código ISO ni una FK. NULL = sin fijar, cae al primer país con puertos en orden alfabético.';
