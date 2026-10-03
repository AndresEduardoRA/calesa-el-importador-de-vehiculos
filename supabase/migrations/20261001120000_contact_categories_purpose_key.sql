-- =============================================================================
-- 20261001120000 — `contact_categories.purpose_key`: qué selector alimenta
-- -----------------------------------------------------------------------------
-- Paso A2 de docs/repuestos-y-flujos.md (§12, detalle en §3.3). Antes de que
-- exista `vehicle_transport` (A3) y su tarjeta «Transporte» (A4), la pantalla
-- de Categorías necesita poder marcar «de qué sirve» una categoría de
-- contactos — Maersk es una empresa configurable, pero "esta categoría son
-- las navieras" es cableado de código, no un dato que el Excel decida.
--
-- Sólo estructura, sin datos: columna nueva (`NULL` en todas las filas por el
-- `DEFAULT` implícito de no poner `DEFAULT`), un CHECK y un UNIQUE. La
-- categoría «Naviera» que ya existe en el seed local
-- (`supabase/seed/02_catalogos.sql:363`) NO se marca acá — se marca desde la
-- UI en cada ambiente, igual que dice §3.3. Cero `INSERT`/`UPDATE` de datos.
--
-- UNIQUE llano, no parcial (`WHERE is_active`): una categoría jubilada
-- CONSERVA su `purpose_key` en vez de perderlo solo. Ver
-- docs/DECISIONES.md, 2026-10-01, para la razón (en corto: desmarcar es
-- explícito y reversible; una jubilada que "soltara" su propósito solo al
-- desactivarse sería un efecto colateral de un toggle que hoy no tiene nada
-- que ver con esto). El helper de selector (`contactos/lib/
-- contact-category-purpose.ts`) sí trata una categoría inactiva como "no
-- marcada" para quien arma el dropdown — la DB y el frontend acuerdan reglas
-- distintas a propósito: la DB protege el dato (nadie más puede tomar el
-- propósito mientras la jubilada lo retenga), el frontend protege la UX
-- (no ofrecer empresas de una categoría que ya no se usa).
--
-- Sin RLS nueva: la policy "contact_categories: admin/owner" (FOR ALL) ya
-- cubre la columna nueva con el mismo predicado que el resto de la fila.
-- Sin REVOKE nuevo: no se crea ninguna función.
-- =============================================================================

BEGIN;

ALTER TABLE "public"."contact_categories"
  ADD COLUMN "purpose_key" "text";

ALTER TABLE "public"."contact_categories"
  ADD CONSTRAINT "contact_categories_purpose_key_chk"
  CHECK (
    "purpose_key" IS NULL
    OR "purpose_key" = ANY (ARRAY[
      'naviera'::"text",
      'taller'::"text",
      'proveedor_repuestos'::"text",
      'bodega_eeuu'::"text",
      'courier'::"text"
    ])
  );

-- UNIQUE deja repetir NULL (Postgres no compara NULLs entre sí) — todas las
-- categorías "sin marcar" conviven sin problema; sólo un valor concreto no
-- puede repetirse en dos filas.
ALTER TABLE "public"."contact_categories"
  ADD CONSTRAINT "contact_categories_purpose_key_key" UNIQUE ("purpose_key");

COMMENT ON COLUMN "public"."contact_categories"."purpose_key" IS 'Qué selector se alimenta de esta categoría: naviera | taller | proveedor_repuestos | bodega_eeuu | courier, o NULL si no se usa como fuente de ningún selector (docs/repuestos-y-flujos.md §3.3). Cableado de código: agregar un valor nuevo es migración + CHECK + el array de contactos/lib/contact-category-purpose.ts, no una fila de catálogo. UNIQUE entre valores no-NULL: dos categorías no pueden declararse "la" fuente del mismo propósito a la vez.';

COMMIT;
