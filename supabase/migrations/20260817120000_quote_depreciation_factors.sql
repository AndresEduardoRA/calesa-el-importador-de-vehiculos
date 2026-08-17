-- =============================================================================
-- 20260817120000 — Tabla quote_depreciation_factors (+ RLS + seed)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- Los factores de depreciación del cotizador viven hoy hardcodeados en
-- `src/features/cotizaciones/depreciation.ts`, en tres arrays `año → factor`
-- (`DP_BY_YEAR`, `DP_BY_YEAR_CHINA`, `DP_BY_YEAR_MOTO`). Cambiar la tabla
-- oficial de depreciación —algo que pasa al menos una vez al año, cuando entra
-- un modelo nuevo— obliga a tocar código y desplegar. Esta migración los mueve
-- a configuración, editable por admin/owner desde la propia app.
--
-- QUÉ NO CAMBIA: EL RESULTADO DE NINGUNA COTIZACIÓN
--
-- Estas tablas NO participan del cálculo. Son un selector de ayuda: las pills
-- bajo la celda "FACTOR DP GASOLINA" escriben un número en
-- `state.gasoline_dp_factor`, y ese número es lo único que entra al modelo
-- (`build-quote-usa.ts`: `fobBase = fobRaw * gasoline_dp_factor`).
--
-- Y ese número ya queda CONGELADO en el snapshot de cada cotización:
--   · USA   → `quotes.constants_snapshot.gasoline_dp_factor`
--   · China → `quotes.china_snapshot.constants_used.quote_gasoline_dp_factor`
-- Ninguna lectura recalcula (el detalle, el listado, el export y el "cotizar de
-- nuevo" leen del snapshot y de las columnas `computed_*`). Por lo tanto editar
-- o dar de baja una fila de esta tabla NO altera retroactivamente ninguna
-- cotización guardada: solo cambia qué pills se ofrecen de acá en adelante.
--
-- El valor POR DEFECTO de la celda sigue viniendo de
-- `app_settings.quote_gasoline_dp_factor` y no se toca acá.
--
-- PATRÓN: calco de `public.tax_ice_brackets`
-- (20260812012809_remote_schema.sql:5945) — la otra ayuda del cotizador con la
-- misma forma: tabla de referencia, lectura para cualquier autenticado,
-- escritura para admin/owner, mismas columnas de auditoría y el mismo trigger
-- `set_updated_at()`.
--
-- SEED: va DENTRO de esta migración, no en `supabase/seed/`. Las tablas `tax_*`
-- tampoco tienen espejo allí (su data se cargó por fuera), y acá el seed es
-- justamente lo que garantiza que el cotizador siga ofreciendo exactamente las
-- mismas 9 pills por variante que ofrecía hardcodeado. Con `on conflict do
-- nothing`, para que un `supabase db reset` o una re-aplicación no pise valores
-- que alguien ya haya editado.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La tabla
-- -----------------------------------------------------------------------------
--
-- `scope` como COLUMNA y no tres tablas: las tres variantes son la misma forma
-- (`año → factor`), y la UI necesita cruzar `usa` ↔ `usa_moto` por año al
-- cambiar el tipo de vehículo, lo que con una sola lectura es trivial.
--
-- `numeric(10,6)` y no `numeric(8,6)` como en `tax_*`: los factores de moto no
-- son proporciones sino multiplicadores (5 … 30). DELIBERADAMENTE NO hay CHECK
-- de rango sobre `factor`: `usa`/`china` van entre 0.326 y 1.0, `usa_moto`
-- entre 5 y 30, y cualquier restricción `<= 1` dejaría a las motos afuera.
CREATE TABLE IF NOT EXISTS public.quote_depreciation_factors (
  id         uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  scope      text NOT NULL,
  year       integer NOT NULL,
  factor     numeric(10,6) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT quote_depreciation_factors_scope_chk
    CHECK (scope IN ('usa', 'usa_moto', 'china')),

  -- Evita dos pills del mismo año dentro de una variante. Es además el target
  -- del `ON CONFLICT` que usa el alta desde la UI: como la baja es LÓGICA
  -- (`is_active = false`, nunca DELETE), "volver a añadir" un año dado de baja
  -- tiene que reactivar la fila existente en vez de fallar por duplicado.
  CONSTRAINT quote_depreciation_factors_key UNIQUE (scope, year)
);

ALTER TABLE public.quote_depreciation_factors OWNER TO postgres;

COMMENT ON TABLE public.quote_depreciation_factors IS
  'Factores de depreciación por año y variante (usa / usa_moto / china) que alimentan las pills del cotizador. Gestionable por admin/owner. NO afecta cotizaciones guardadas: el factor usado queda congelado en quotes.constants_snapshot / quotes.china_snapshot.';

COMMENT ON COLUMN public.quote_depreciation_factors.scope IS
  'usa = auto/híbrido/USA→Chile · usa_moto = motos (multiplicadores 5-30, no proporciones) · china = cotizador China.';

COMMENT ON COLUMN public.quote_depreciation_factors.is_active IS
  'Baja lógica. El cotizador solo lee is_active = true; el editor las ve todas. Nunca se borra una fila: se pierde la trazabilidad de qué factores existieron.';

-- Sostiene el `ORDER BY scope, sort_order` con el que se leen las pills.
CREATE INDEX IF NOT EXISTS idx_quote_depreciation_factors_scope_sort
  ON public.quote_depreciation_factors (scope, sort_order);

-- Mismo trigger que `tax_ice_brackets` y `tax_vehicle_types`.
DROP TRIGGER IF EXISTS trg_quote_depreciation_factors_upd
  ON public.quote_depreciation_factors;

CREATE TRIGGER trg_quote_depreciation_factors_upd
  BEFORE UPDATE ON public.quote_depreciation_factors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Permisos y RLS
-- -----------------------------------------------------------------------------
--
-- Copia literal del bloque de `tax_ice_brackets`. `anon` no recibe GRANT
-- (las default privileges del esquema solo alcanzan a postgres/authenticated/
-- service_role), y el REVOKE explícito lo deja escrito en vez de depender de
-- que esas default privileges estén presentes en todos los entornos.
GRANT ALL ON TABLE public.quote_depreciation_factors TO authenticated;
GRANT ALL ON TABLE public.quote_depreciation_factors TO service_role;
REVOKE ALL ON TABLE public.quote_depreciation_factors FROM anon;

ALTER TABLE public.quote_depreciation_factors ENABLE ROW LEVEL SECURITY;

-- Lectura para cualquier autenticado: el asesor necesita ver las pills, aunque
-- no pueda editarlas.
DROP POLICY IF EXISTS "quote_depreciation_factors: leer"
  ON public.quote_depreciation_factors;

CREATE POLICY "quote_depreciation_factors: leer"
  ON public.quote_depreciation_factors
  FOR SELECT TO authenticated
  USING (true);

-- Escritura solo para roles superiores a asesor. Se decide contra el enum
-- `user_role` vía `get_my_role()`, igual que las demás ayudas del cotizador
-- (`tax_*`, `transport_*`), no contra el catálogo RBAC por claves: hoy ninguna
-- clave de `public.permissions` cubre cotizaciones.
--
-- Este es el candado REAL. Las server actions repiten el chequeo con
-- `checkAdminOrOwner()` para poder devolver `{ error }` al cliente, y la UI
-- oculta el enlace según la perspectiva; ninguna de esas dos capas es una
-- barrera de seguridad por sí sola.
DROP POLICY IF EXISTS "quote_depreciation_factors: gestionar"
  ON public.quote_depreciation_factors;

CREATE POLICY "quote_depreciation_factors: gestionar"
  ON public.quote_depreciation_factors
  TO authenticated
  USING (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
  WITH CHECK (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]));

-- -----------------------------------------------------------------------------
-- 3. Seed — los valores hardcodeados de hoy, idénticos
-- -----------------------------------------------------------------------------
--
-- Origen: `src/features/cotizaciones/depreciation.ts` tal como está antes de
-- esta migración. `sort_order` = el índice del array (0…8), para que las pills
-- salgan en el mismo orden visual 2026 → 2018.
--
-- `usa` y `china` son idénticas fila por fila. Se siembran por separado igual,
-- porque son configuraciones independientes: el sentido de esta migración es
-- justamente que puedan divergir sin tocar código.
--
-- `ON CONFLICT DO NOTHING`: si la fila ya existe (re-aplicación, `db reset` con
-- datos ya editados) se respeta lo que hay. Este seed siembra, no reinicia.
INSERT INTO public.quote_depreciation_factors (scope, year, factor, sort_order)
VALUES
  -- USA — auto gasolina / híbrido / USA→Chile (DP_BY_YEAR)
  ('usa',      2026, 1.0,   0),
  ('usa',      2025, 0.8,   1),
  ('usa',      2024, 0.64,  2),
  ('usa',      2023, 0.512, 3),
  ('usa',      2022, 0.41,  4),
  ('usa',      2021, 0.328, 5),
  ('usa',      2020, 0.328, 6),
  ('usa',      2019, 0.328, 7),
  ('usa',      2018, 0.326, 8),

  -- USA — motos (DP_BY_YEAR_MOTO). Multiplicadores, no proporciones: ver el
  -- comentario de la columna `factor` y el CHECK que deliberadamente no existe.
  ('usa_moto', 2026, 5,     0),
  ('usa_moto', 2025, 10,    1),
  ('usa_moto', 2024, 20,    2),
  ('usa_moto', 2023, 25,    3),
  ('usa_moto', 2022, 30,    4),
  ('usa_moto', 2021, 30,    5),
  ('usa_moto', 2020, 30,    6),
  ('usa_moto', 2019, 30,    7),
  ('usa_moto', 2018, 30,    8),

  -- China (DP_BY_YEAR_CHINA)
  ('china',    2026, 1.0,   0),
  ('china',    2025, 0.8,   1),
  ('china',    2024, 0.64,  2),
  ('china',    2023, 0.512, 3),
  ('china',    2022, 0.41,  4),
  ('china',    2021, 0.328, 5),
  ('china',    2020, 0.328, 6),
  ('china',    2019, 0.328, 7),
  ('china',    2018, 0.326, 8)
ON CONFLICT (scope, year) DO NOTHING;
