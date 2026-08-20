-- =============================================================================
-- 20260820130000 — Preventa/Final: vínculo obligatorio a vehículo + edición
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- El eje preventa/final YA existe en el esquema desde el dump inicial:
-- `quotes.kind` es `'preliminary' | 'final'` con CHECK, y su COMMENT dice
-- "preliminary = preventa/aproximada; final = postventa con invoice"
-- (20260812012809_remote_schema.sql:5544 y :5599). Los dos cotizadores ya lo
-- escriben y el listado ya filtra por él. Lo que NUNCA existió son las dos
-- reglas que le dan sentido al negocio:
--
--   1. Una cotización FINAL es una venta real y debe apuntar a un vehículo
--      concreto. Hoy nada lo impide: se puede marcar `final` con los tres
--      vínculos en NULL.
--   2. Una cotización guardada no se edita. Hoy eso es cierto sólo *de facto*
--      —no hay UI ni server action que haga UPDATE— pero la policy
--      "quotes: editar" (:9026) permite a cualquier autor reescribir montos por
--      PostgREST directo, sin WITH CHECK y sin restricción por columna.
--
-- Esta migración convierte las dos en reglas de la base.
--
-- POR QUÉ UNA TERCERA FK Y NO UN PAR POLIMÓRFICO (vehicle_kind, vehicle_ref_id)
--
-- `quotes` ya tiene DOS FKs separadas nullable a vehículos: `vehicle_id` →
-- `vehicles` (subasta USA) y `catalog_vehicle_id` → `catalog_vehicles`
-- (catálogo China). Sumar `office_vehicle_id` es continuar ese patrón, no
-- inventar uno. Un par polimórfico, en cambio:
--
--   · No puede tener FK. Se pierde el ON DELETE y nada impide apuntar a un id
--     inexistente. Hoy `vehicle_id` incluso BLOQUEA el borrado de un `vehicles`
--     con cotizaciones (NO ACTION), y eso es una garantía que no queremos
--     cambiar por una columna de texto.
--   · Rompe PostgREST. Los embeds `vehicle:vehicles(...)` y
--     `catalog:catalog_vehicles(...)` que usan `queries/quote-select.ts`,
--     `queries/quotes-list.ts` y `queries/quote-for-share.ts` dependen de que la
--     FK esté declarada. Sin ella habría que hacer N queries o joins a mano:
--     reescribiría toda la capa de lectura de la feature.
--   · No hay supertipo que valga la pena. `vehicles` gira sobre `lot` NOT NULL +
--     doce columnas de subasta + toda la logística; `catalog_vehicles` sobre
--     `category_id` + un `description` largo; `office_vehicles` sobre
--     `brand`/`model`/`title` + cuatro precios de venta. No comparten forma.
--
-- Costo real de la decisión: una columna nullable y un índice parcial.
--
-- POR QUÉ EL CHECK NO TIENE RAMA 'office' TODAVÍA
--
-- `import_source` hoy es `('usa','china')`. El tercer valor 'office' (venta en
-- plaza a precio cerrado, sin GA/IVA/ICE) necesita motor de cálculo y tarjeta de
-- exportación propios, y llega en su propia migración. Mientras tanto un
-- vehículo de oficina se vende con `import_source='china'|'usa'` mostrándole al
-- cliente el desglose de su importación original, que es el otro modo que el
-- negocio pidió. El CHECK ya contempla ese caso.
--
-- VERIFICADO ANTES DE ESCRIBIRLA: en la BD local no hay ninguna fila
-- `kind='final'` que violara el constraint, así que entra directo, sin
-- NOT VALID ni backfill. El mismo query debe correrse contra producción:
--
--   select id, import_source, vehicle_id, catalog_vehicle_id from quotes
--   where kind='final' and not (
--     (import_source='usa'   and vehicle_id is not null) or
--     (import_source='china' and catalog_vehicle_id is not null));
--
-- Idempotente: `IF NOT EXISTS` / `DROP ... IF EXISTS` antes de cada CREATE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. `quotes.office_vehicle_id` — la tercera FK
-- -----------------------------------------------------------------------------
--
-- `ON DELETE SET NULL` espeja a `catalog_vehicle_id` y NO a `vehicle_id`: el
-- catálogo Oficina es material de venta que se da de baja y se reemplaza, no un
-- registro de importación que hay que preservar. Que se borre la publicación no
-- debe impedir borrarla ni romper la cotización histórica; el `title` de la
-- cotización conserva de qué vehículo se trataba.
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS office_vehicle_id uuid
    REFERENCES public.office_vehicles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.quotes.office_vehicle_id IS
  'Vehículo del catálogo Oficina que se vende en esta cotización (opcional). Tercera FK separada y no un par polimórfico: mantiene integridad referencial real y los embeds de PostgREST. ON DELETE SET NULL.';

-- Parcial: la enorme mayoría de las cotizaciones no son de oficina. Mismo
-- criterio que `idx_office_vehicles_source`.
CREATE INDEX IF NOT EXISTS idx_quotes_office_vehicle
  ON public.quotes (office_vehicle_id)
  WHERE office_vehicle_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Una cotización FINAL exige vehículo vinculado
-- -----------------------------------------------------------------------------
--
-- Una PREVENTA no exige nada: cotizar por un link de Copart o por un título
-- suelto, sin vehículo dado de alta, es el caso normal y frecuente.
--
-- Una FINAL sí, y el vínculo válido depende del origen:
--   · usa    → `vehicle_id`. `reference_url` ya NO alcanza: para cerrar una
--              venta el vehículo tiene que estar dado de alta en inventario.
--   · china  → `catalog_vehicle_id` (se importa del catálogo China) o
--              `office_vehicle_id` (ya está en la oficina y se vende en plaza
--              mostrando el desglose de su importación).
--
-- El constraint es la defensa REAL, no el server action: la policy
-- "quotes: editar" permite UPDATE de cualquier columna por PostgREST directo,
-- así que una validación que viva sólo en TypeScript es una sugerencia. El
-- server action igual valida antes, para dar el mensaje en español en vez de un
-- error de constraint crudo — mismo criterio que ya usa `office-actions.ts`
-- ("el gating por rol aquí es de UX; la seguridad real la aplica RLS").
ALTER TABLE public.quotes
  DROP CONSTRAINT IF EXISTS quotes_final_requires_vehicle;

ALTER TABLE public.quotes
  ADD CONSTRAINT quotes_final_requires_vehicle CHECK (
    kind <> 'final' OR (
      (import_source = 'usa'   AND vehicle_id IS NOT NULL) OR
      (import_source = 'china' AND (catalog_vehicle_id IS NOT NULL
                                 OR office_vehicle_id  IS NOT NULL))
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Una cotización FINAL sólo la edita admin/owner
-- -----------------------------------------------------------------------------
--
-- ORDEN DE LA LÓGICA, Y POR QUÉ IMPORTA:
--
-- Primero se calcula el diff OLD vs NEW descartando las columnas de contador y
-- de moderación. Si ese diff queda VACÍO se permite el UPDATE **sin mirar el
-- rol**. Recién si el diff tiene contenido se evalúa quién es el actor.
--
-- Hacerlo al revés —chequear el rol primero— rompería funcionalidad viva: los
-- contadores de `quotes` los escriben triggers de OTRAS tablas
-- (`tg_quote_favorites_count` sobre `quote_favorites`,
-- `tg_quote_reports_apply` sobre `quote_reports`, :4157 y :4176). Esos triggers
-- corren con el rol del asesor que dio favorito o reportó. Con el chequeo
-- adelante, un asesor no podría dar favorito a una cotización final ni
-- reportarla — funciones que nada tienen que ver con editar montos.
--
-- Por eso la lista de descarte incluye también `reported_by`/`reported_at`/
-- `report_reason`: son las columnas legacy que `tg_quote_reports_apply` escribe
-- junto al contador ("campos legacy: reflejan el último reporte", :4191).
-- Y `updated_at`, que lo pisa `trg_quotes_upd` en todo UPDATE.
--
-- La conversión preventa → final NO queda bloqueada: se mira `OLD.kind`, así que
-- el autor de una preventa puede convertirla. A partir de ahí queda congelada
-- para él, que es exactamente la regla pedida.
CREATE OR REPLACE FUNCTION public.enforce_final_quote_edit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  -- Ruido: contadores y campos legacy de moderación que escriben triggers de
  -- otras tablas, más el `updated_at` que pisa `trg_quotes_upd`.
  v_ignored text[] := ARRAY[
    'favorites_count', 'reports_count', 'view_count', 'last_viewed_at',
    'updated_at', 'reported_by', 'reported_at', 'report_reason'
  ];
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOREACH k IN ARRAY v_ignored LOOP
    v_old := v_old - k;
    v_new := v_new - k;
  END LOOP;

  -- Diff vacío = sólo cambiaron contadores/moderación. Pasa sin mirar el rol.
  IF v_old = v_new THEN
    RETURN NEW;
  END IF;

  IF OLD.kind = 'final'
     AND COALESCE(public.get_my_role()::text, '') NOT IN ('admin', 'owner') THEN
    RAISE EXCEPTION
      'Una cotización final sólo puede editarla un administrador'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_final_quote_edit() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_final_quote_edit() IS
  'Bloquea la edición de una cotización final salvo admin/owner. Calcula el diff ANTES de mirar el rol y deja pasar los cambios que sólo tocan contadores/moderación, para no romper favoritos ni reportes sobre cotizaciones finales.';

DROP TRIGGER IF EXISTS trg_quotes_enforce_final ON public.quotes;

CREATE TRIGGER trg_quotes_enforce_final
  BEFORE UPDATE ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_final_quote_edit();
