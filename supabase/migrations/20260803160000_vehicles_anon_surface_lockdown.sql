-- =============================================================================
-- 20260803160000 — Escombros de `anon` sobre vehicles / vehicle_states /
--                  vehicle_state_transitions
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Reapunta las tres políticas de SELECT que hoy son `TO public` para que
--     sean `TO authenticated`.
--   · Revoca los privilegios de tabla de `anon` sobre las tres tablas.
--
-- Continúa a 20260803150000, que cerró los dos vectores de `anon` sobre
-- profiles. Mismo origen, misma decisión, distinta forma de aplicarla — y la
-- diferencia importa, ver abajo.
--
-- =============================================================================
-- QUÉ ESTABA EXPUESTO
-- -----------------------------------------------------------------------------
-- Con la clave anon —que viaja en el bundle público del frontend— cualquiera
-- leía sin autenticarse:
--
--   vehicles                   8 de 8 filas  (todas las columnas: lote, VIN,
--                                            buy_now_price, estimated_retail_value,
--                                            costos, el inventario entero)
--   vehicle_states            24 de 24
--   vehicle_state_transitions 45 de 45      (el flujo de estados completo)
--
-- Las tres políticas servían a la página /inventario, borrada en c74af7b
-- (2026-06-04) junto con /asesores, /u/[slug] y el grupo (public)/ entero. Son
-- escombros de ese borrado, no decisiones de producto.
--
-- Verificado que no queda consumidor: los 34 puntos del código que leen estas
-- tres tablas viven en queries/ ('server-only'), actions/ ('use server') y tres
-- *.client.ts que usan @/lib/supabase/client —el cliente que lleva la sesión—,
-- y todas las rutas que los renderizan cuelgan de (dashboard)/layout.tsx o de
-- (editor)/layout.tsx, que llaman a requireProfile(). No hay sitemap, no hay
-- robots.txt, y las únicas suscripciones realtime son sobre quote_comments y
-- notifications.
--
-- =============================================================================
-- POR QUÉ SE REAPUNTAN Y NO SE ELIMINAN (la diferencia con 20260803150000)
-- -----------------------------------------------------------------------------
-- En profiles había DOS políticas de SELECT: una `TO authenticated` y otra
-- `TO public`. Borrar la segunda no le quitaba nada a nadie.
--
-- Acá no. `vehicles: lectura pública`, `vehicle_states: leer todos` y
-- `vehicle_state_transitions: leer todos` son las **únicas** políticas de SELECT
-- de sus tablas: las de `owner CRUD` son `FOR ALL TO authenticated` y solo
-- alcanzan al owner. Borrarlas dejaría a advisor y admin sin poder leer el
-- inventario ni los estados — o sea, la aplicación entera caída.
--
-- Por eso se recrean con la misma expresión y `TO authenticated`. El cambio
-- observable es exactamente uno: `anon` deja de pasar. Ningún usuario
-- autenticado pierde una sola fila.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. vehicles
-- -----------------------------------------------------------------------------
-- Se aprovecha para renombrarla: "lectura pública" describía justamente lo que
-- esta migración elimina, y dejar ese nombre sobre una política `TO
-- authenticated` es una trampa para el próximo que lea el schema. Las otras dos
-- se llaman "leer todos", que sigue siendo cierto, y se conservan tal cual para
-- no ensuciar el diff.
--
-- El USING se copia palabra por palabra: `deleted_at IS NULL` sigue ocultando
-- los vehículos borrados en blando, como hasta ahora.
drop policy if exists "vehicles: lectura pública" on "public"."vehicles";

create policy "vehicles: leer todos autenticado"
  on "public"."vehicles"
  for select
  to "authenticated"
  using ("deleted_at" is null);

comment on policy "vehicles: leer todos autenticado" on "public"."vehicles" is
  'Cualquier usuario autenticado lee el inventario no borrado. Antes se llamaba '
  '"vehicles: lectura publica" y era TO public, lo que dejaba a anon leer lote, '
  'VIN y precios sin autenticarse; servia a la pagina /inventario, borrada en '
  'c74af7b. Ver 20260803160000.';

-- -----------------------------------------------------------------------------
-- 2. vehicle_states
-- -----------------------------------------------------------------------------
drop policy if exists "vehicle_states: leer todos" on "public"."vehicle_states";

create policy "vehicle_states: leer todos"
  on "public"."vehicle_states"
  for select
  to "authenticated"
  using (true);

comment on policy "vehicle_states: leer todos" on "public"."vehicle_states" is
  'Cualquier usuario autenticado lee el catalogo de estados. Era TO public por '
  'la pagina /inventario, borrada en c74af7b. Ver 20260803160000.';

-- -----------------------------------------------------------------------------
-- 3. vehicle_state_transitions
-- -----------------------------------------------------------------------------
drop policy if exists "vehicle_state_transitions: leer todos" on "public"."vehicle_state_transitions";

create policy "vehicle_state_transitions: leer todos"
  on "public"."vehicle_state_transitions"
  for select
  to "authenticated"
  using (true);

comment on policy "vehicle_state_transitions: leer todos" on "public"."vehicle_state_transitions" is
  'Cualquier usuario autenticado lee el grafo de transiciones. Era TO public por '
  'la pagina /inventario, borrada en c74af7b. Ver 20260803160000.';

-- =============================================================================
-- LOS GRANT DE TABLA — mismo criterio que 20260803150000
-- -----------------------------------------------------------------------------
-- `GRANT ALL ON TABLE … TO anon` es el patrón por defecto de Supabase sobre las
-- 57 tablas de `public`. Se revoca entero, no solo el SELECT, por las mismas dos
-- razones de la migración anterior: el privilegio concedido sin razón convierte
-- cualquier política `TO public` futura en un agujero, y TRUNCATE no está sujeto
-- a RLS en absoluto, así que ahí el GRANT es el único control.
--
-- Con esto, las tres tablas que todavía tenían una política que alcanzaba a
-- `anon` dejan de tenerla. Las otras 53 tablas de `public` conservan el GRANT a
-- `anon` **sin ninguna política que lo respalde** — inofensivo hoy porque RLS
-- deniega por defecto, pero es el barrido que queda pendiente (ver
-- docs/rbac/README.md).
revoke all on table "public"."vehicles" from "anon";
revoke all on table "public"."vehicle_states" from "anon";
revoke all on table "public"."vehicle_state_transitions" from "anon";

-- `authenticated` no se toca: conserva sus GRANT y sus políticas.
-- =============================================================================
