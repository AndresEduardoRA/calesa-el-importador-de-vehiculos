-- =============================================================================
-- 20260806250000 — Subir el término constante de can_access_vehicle_logistics()
--                  a las 4 políticas de lectura que la invocan por fila
-- -----------------------------------------------------------------------------
-- LA REGRESIÓN QUE ESTO ARREGLA (medida en la Fase 2, `20260804200000`)
--
--   `can_access_vehicle_logistics(p_vehicle_id)` se evalúa **por fila**: depende
--   de `vehicle_id`, así que el planificador no la puede hoistear. Su primera
--   línea era `get_my_role()` —un index scan por PK sobre `profiles`— y la Fase 2
--   la cambió por `has_permission('logistics.read.all')`, que son dos capas de
--   función `SECURITY DEFINER` (`has_permission` → `my_permissions`) más un join
--   sobre `user_roles ⋈ role_permissions`. Sobre 4000 filas de sonda eso midió
--   ~3× por fila (342–394 ms → 816–1235 ms).
--
--   Hoy es irrelevante —`vehicle_expenses` tiene 0 filas en la semilla— pero el
--   costo crece linealmente con el uso, y la forma es la equivocada: **el término
--   `has_permission('logistics.read.all')` no depende de la fila**. Se está
--   pagando 4000 veces algo cuya respuesta es la misma las 4000.
--
-- EL ARREGLO
--
--   El mismo patrón que el proyecto ya usa en las 24 políticas que llaman a la
--   fachada: envolver el término constante en una subconsulta escalar para que
--   PostgreSQL lo promueva a `InitPlan` y lo evalúe **una vez por sentencia**.
--
--       -- antes
--       USING ((deleted_at IS NULL) AND can_access_vehicle_logistics(vehicle_id))
--       -- después
--       USING ((deleted_at IS NULL)
--              AND ((SELECT public.has_permission('logistics.read.all'))
--                   OR public.can_access_vehicle_logistics(vehicle_id)))
--
--   Para quien tiene `logistics.read.all` (owner y admin) el `InitPlan` da true,
--   el `OR` corta por izquierda y **la función no se llama ni una vez**. Para
--   quien no lo tiene, el `InitPlan` da false y se evalúa por fila igual que
--   antes: no gana ni pierde.
--
-- POR QUÉ LA SEMÁNTICA NO CAMBIA — es la parte que hay que creer, no suponer
--
--   El cuerpo de la función es, literalmente, `A or g(fila)`, donde
--   `A = has_permission('logistics.read.all')` y `g` son los tres `EXISTS` que sí
--   dependen de la fila. La política pasa de `f(fila)` a `A or f(fila)`, o sea
--
--       A or (A or g(fila))   ≡   A or g(fila)   ≡   f(fila)
--
--   por idempotencia y asociatividad del `or`. **No es una aproximación: es la
--   misma expresión booleana.** Los tres valores posibles coinciden, incluido
--   `NULL` (si `A` es NULL, `NULL or x` da lo mismo en las dos formas).
--
--   El baseline es la prueba: las filas de `rls_sweep` de las 4 tablas × los 5
--   actores tienen que quedar **byte a byte idénticas**. Un solo `value` que se
--   mueva significa que alguien ganó o perdió acceso.
--
-- ⚠ POR QUÉ **NO** SE SACA EL TÉRMINO DEL CUERPO DE LA FUNCIÓN
--
--   La nota de la Fase 2 en `docs/rbac/README.md` describe el arreglo como
--   "sacar el término constante del cuerpo de la función y subirlo a las 4
--   políticas". **La primera mitad de esa frase es incorrecta y no se ejecuta.**
--
--   `can_access_vehicle_logistics()` no es solo un predicado de RLS: el frontend
--   la invoca **directo como RPC**, en dos lugares, para distinguir "no tenés
--   acceso a este vehículo" de "este vehículo no tiene documentos todavía":
--
--       src/features/vehiculos/queries/vehicle-logistics.ts
--       src/features/vehiculos/queries/vehicle-logistics-summary.client.ts
--
--   Los dos hacen `if (access !== true) return EMPTY`. Si se le quitara el
--   término `A` al cuerpo, un owner o un admin abriendo un vehículo que no está
--   ligado a ninguno de sus leads recibiría `false` de esa RPC y vería el estado
--   vacío de "sin acceso" — **mientras RLS, con el término ya subido a la
--   política, le deja leer las filas igual**. Serían dos fuentes de verdad
--   discrepando sobre la misma pregunta, que es exactamente lo que la Fase 3
--   existió para eliminar.
--
--   Dejando el término en el cuerpo, la RPC sigue respondiendo lo mismo que RLS
--   y el hoist funciona igual: el `OR` de la política corta antes de llamarla.
--   El costo es un término booleano redundante en la expresión, que es
--   precisamente lo que lo hace seguro.
--
-- QUÉ **NO** SE TOCA
--
--   · `shipments: leer` y `customs_declarations: leer`. También invocan a la
--     función, pero **dentro de un `EXISTS`** y **ya tienen** el
--     `(SELECT has_permission('logistics.read.all'))` hoisteado en el nivel de
--     arriba (se lo puso la Fase 2 al cerrar las dos fugas de §2.3). Ahí el corte
--     por izquierda ya ocurre; agregarles el término otra vez no cambiaría nada.
--     Por eso son 4 políticas y no 6.
--
--   · El cuerpo de `can_access_vehicle_logistics()`: byte a byte igual.
--
--   · Ninguna política de escritura. Las de `INSERT`/`UPDATE`/`DELETE` de estas
--     tablas pasan por `has_permission('logistics.*.write')`, que ya está
--     hoisteada, y no llaman a esta función.
--
-- REVERSIÓN — el texto anterior de las 4 está en `docs/rbac/baseline-policies.sql`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · Las dos con `deleted_at`
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "vehicle_documents: leer" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: leer"
  ON "public"."vehicle_documents"
  FOR SELECT TO "authenticated"
  USING (
    "deleted_at" IS NULL
    AND (
      (SELECT "public"."has_permission"('logistics.read.all'))
      OR "public"."can_access_vehicle_logistics"("vehicle_id")
    )
  );

DROP POLICY IF EXISTS "vehicle_expenses: leer" ON "public"."vehicle_expenses";
CREATE POLICY "vehicle_expenses: leer"
  ON "public"."vehicle_expenses"
  FOR SELECT TO "authenticated"
  USING (
    "deleted_at" IS NULL
    AND (
      (SELECT "public"."has_permission"('logistics.read.all'))
      OR "public"."can_access_vehicle_logistics"("vehicle_id")
    )
  );

-- -----------------------------------------------------------------------------
-- §2 · Las dos tablas puente
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "shipment_vehicles: leer" ON "public"."shipment_vehicles";
CREATE POLICY "shipment_vehicles: leer"
  ON "public"."shipment_vehicles"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "public"."has_permission"('logistics.read.all'))
    OR "public"."can_access_vehicle_logistics"("vehicle_id")
  );

DROP POLICY IF EXISTS "customs_declaration_vehicles: leer" ON "public"."customs_declaration_vehicles";
CREATE POLICY "customs_declaration_vehicles: leer"
  ON "public"."customs_declaration_vehicles"
  FOR SELECT TO "authenticated"
  USING (
    (SELECT "public"."has_permission"('logistics.read.all'))
    OR "public"."can_access_vehicle_logistics"("vehicle_id")
  );

-- -----------------------------------------------------------------------------
-- §3 · Verificación dentro de la propia migración
-- -----------------------------------------------------------------------------
-- No alcanza con que las políticas existan: hay que comprobar que quedaron las
-- 4, que siguen siendo `SELECT` para `authenticated`, y que el `qual` compilado
-- contiene **las dos** mitades (el `SELECT has_permission` hoisteado y la
-- llamada por fila). Si algo de esto falla, la CLI revierte el archivo entero.

DO $$
DECLARE
  v_missing text[];
  v_body    text;
  r         record;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('vehicle_documents',            'vehicle_documents: leer'),
      ('vehicle_expenses',             'vehicle_expenses: leer'),
      ('shipment_vehicles',            'shipment_vehicles: leer'),
      ('customs_declaration_vehicles', 'customs_declaration_vehicles: leer')
    ) v(tbl, pol)
  LOOP
    SELECT p.qual INTO v_body
      FROM "pg_policies" p
     WHERE p.schemaname = 'public' AND p.tablename = r.tbl AND p.policyname = r.pol
       AND p.cmd = 'SELECT' AND p.roles::text[] = ARRAY['authenticated'];

    IF v_body IS NULL THEN
      v_missing := v_missing || format('%s: ausente o cambió de cmd/rol', r.pol);
    ELSIF v_body NOT LIKE '%SELECT has_permission(''logistics.read.all''%' THEN
      v_missing := v_missing || format('%s: sin el término hoisteado', r.pol);
    ELSIF v_body NOT LIKE '%can_access_vehicle_logistics%' THEN
      v_missing := v_missing || format('%s: perdió la llamada por fila', r.pol);
    END IF;
  END LOOP;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'logistics_read_hoist: %', array_to_string(v_missing, ' | ');
  END IF;

  -- El cuerpo de la función NO se tocó: sigue teniendo su propio término
  -- constante, que es lo que mantiene coherentes a las dos RPC del frontend.
  SELECT p.prosrc INTO v_body
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'can_access_vehicle_logistics';

  IF v_body NOT LIKE '%has_permission(''logistics.read.all'')%' THEN
    RAISE EXCEPTION 'logistics_read_hoist: el cuerpo de can_access_vehicle_logistics() perdió su término constante; las dos RPC del frontend dejarían de coincidir con RLS';
  END IF;

  RAISE NOTICE 'logistics_read_hoist: OK — 4 políticas con el término hoisteado; el cuerpo de la función intacto.';
END
$$;
