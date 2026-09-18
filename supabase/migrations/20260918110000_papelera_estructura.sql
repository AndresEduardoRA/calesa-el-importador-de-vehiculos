-- =============================================================================
-- 20260918110000 — Estructura de la papelera de vehículos (sin lectores ni
-- escritores todavía)
-- -----------------------------------------------------------------------------
-- Etapa 2 de docs/papelera-vehiculos.md §11. Sólo agrega objetos; nada en la
-- base ni en `src/` los lee ni los escribe todavía. Es la precondición para
-- que la Etapa 3a pueda existir (el filtro necesita una columna que filtrar),
-- pero por sí sola no cambia ningún comportamiento observable — el segundo
-- invariante de corte del §11 ("sin vehículos invisibles"): agregar un filtro
-- sobre una columna que está en NULL en todas las filas no cambia nada, y
-- esta migración no agrega ningún filtro, sólo la columna.
--
-- QUÉ ENTRA (docs/papelera-vehiculos.md §2, §3, §4):
--   1. `trash_batches` — identidad del lote (§3). RLS: SELECT admin/owner
--      todo, asesor lo suyo (`created_by = auth.uid()`); NINGUNA política de
--      escritura — los únicos caminos de escritura son las RPC
--      `SECURITY DEFINER` de la Etapa 5/6/7, que corren como `postgres` y
--      bypasean RLS. Append-only y nunca se borra (§3): las cuatro raíces
--      referencian `trash_batches(id)` con `ON DELETE RESTRICT`.
--   2. `storage_gc_queue` — cola de objetos de storage a borrar en la purga
--      (§4.1, capa 4 reubicada). Sin política de RLS ninguna: sólo la lee y
--      la escribe `service_role` (el job de `pg_cron` vía la RPC de purga, y
--      la edge function `trash-storage-gc`, Etapa 7). Con RLS igual
--      habilitada y cero políticas (no "sin RLS"): `pg_default_acl` le suma
--      `anon`/`authenticated` al ACL de tabla por default en este proyecto
--      (docs/ESTADO.md, "REVOKE ALL … FROM PUBLIC no le quita nada a anon"),
--      así que lo que de verdad la cierra es la RLS sin políticas, no el
--      GRANT — el mismo punto que ese documento ya deja registrado para
--      funciones.
--   3. Columnas nuevas en las cuatro raíces (`vehicles`, `catalog_vehicles`,
--      `office_vehicles`, `quotes`): `deleted_at`/`deleted_by`/
--      `trash_batch_id` en las tres últimas; sólo `trash_batch_id` en
--      `vehicles`, que ya tiene `deleted_at`/`deleted_by` del mecanismo
--      actual de USA (intro del documento). Todas nacen en NULL.
--   4. El CHECK de par (`(deleted_at IS NULL) = (trash_batch_id IS NULL)`,
--      §2.1) en las cuatro. En `catalog_vehicles`/`office_vehicles`/`quotes`
--      entra validado de una (0 filas: las tres columnas recién nacen, así
--      que el par siempre se cumple). En `vehicles` entra `NOT VALID`: la
--      base YA tiene vehículos USA con `deleted_at IS NOT NULL` de antes de
--      este documento (el legado, §0.1) y `trash_batch_id` nace NULL en
--      todas las filas — validar de una reventaría contra ese legado. El
--      `VALIDATE CONSTRAINT` es la Etapa 6, después de que esa migración
--      envuelva al legado en lotes `kind = 'legacy'`.
--   5. Un índice parcial `WHERE trash_batch_id IS NOT NULL` por raíz: es la
--      clave que la purga va a usar (§3, "indexable... y lo que la purga usa
--      como clave").
--
-- QUÉ NO ENTRA TODAVÍA (a propósito, es la Etapa 3a/3b/5/6/7):
--   Ningún `SELECT`/`UPDATE` filtra por estas columnas. Ninguna vista de
--   `web` las conoce. Ninguna RPC las escribe. `delete_vehicle` sigue igual.
--   Los gates de borrado de China/Oficina siguen igual. El borrado duro de
--   China/Oficina sigue igual. Nada de esto se toca hasta que 3a (los
--   lectores) esté mergeado — es el primer invariante de corte del §11.
--
-- CONTEO QUE PRUEBA QUE NO CAMBIÓ NADA (verificado localmente tras
-- `pnpm supabase db reset`, antes de commitear — `total` / `trash_batch_id
-- no nulo` / `deleted_at no nulo`):
--   · catalog_vehicles: 12 / 0 / 0
--   · office_vehicles:  20 / 0 / 0
--   · quotes:           53 / 0 / 0
--   · vehicles:         70 / 4 / 4
--   Las tres primeras dan 0 en las tres columnas nuevas: ni esta migración
--   ni nada en `src/` las escribe. `vehicles` no da 0/0 en `trash_batch_id`
--   porque `supabase/seed/03_inventario.sql` reproduce, desde antes de este
--   documento, 4 vehículos USA "borrados sin lote" (comentario de esa
--   sección) — y ese fixture, para seguir insertándose bajo el
--   `vehicles_trash_pair_chk` nuevo (que si aplica sobre todo INSERT, `NOT
--   VALID` sólo exime a las filas previas a la migración, no a las que el
--   seed re-crea en cada reset), ahora envuelve esos 4 en su propio lote
--   `trash_batches (kind = 'legacy')` — uno por vehículo, mismo criterio que
--   usará la Etapa 6 real. No es la migración escribiendo la columna: es el
--   seed manteniendo consistente, bajo el CHECK nuevo, un fixture que ya
--   existía. Ningún otro lector ni escritor de la papelera existe todavía;
--   nada en `src/` sabe que esos 4 vehículos o ese lote existen.
--
-- Idempotente vía `IF NOT EXISTS`/`ADD COLUMN IF NOT EXISTS` donde aplica.
-- REVERSIÓN: `DROP TABLE storage_gc_queue, trash_batches; ALTER TABLE ...
-- DROP COLUMN ...` en las cuatro raíces — nada las usa todavía.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. trash_batches
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "public"."trash_batches" (
    "id"             "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "kind"           "text" NOT NULL,
    "note"           "text",
    "created_by"     "uuid",
    "created_at"     timestamp with time zone DEFAULT "now"() NOT NULL,
    "purge_after"    timestamp with time zone NOT NULL,
    "status"         "text" DEFAULT 'trashed'::"text" NOT NULL,
    "restored_at"    timestamp with time zone,
    "restored_by"    "uuid",
    "purged_at"      timestamp with time zone,
    "purged_by"      "uuid",
    "purge_attempts" integer DEFAULT 0 NOT NULL,
    "purge_error"    "text",
    "links"          "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "summary"        "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "trash_batches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trash_batches_kind_chk" CHECK (("kind" = ANY (ARRAY['single'::"text", 'bulk'::"text", 'legacy'::"text"]))),
    CONSTRAINT "trash_batches_status_chk" CHECK (("status" = ANY (ARRAY['trashed'::"text", 'restored'::"text", 'purged'::"text"])))
);

ALTER TABLE "public"."trash_batches" OWNER TO "postgres";

COMMENT ON TABLE "public"."trash_batches" IS 'Un lote de "mandar a la papelera", de un vehículo o de doscientos (docs/papelera-vehiculos.md §3). Unidad de restaurar y de purgar. Nunca se borra (las cuatro raíces referencian su id con ON DELETE RESTRICT): sobrevive a la purga como constancia de qué se borró. Etapa 2: sólo estructura, ningún escritor todavía (las RPC llegan en las etapas 5/6/7).';
COMMENT ON COLUMN "public"."trash_batches"."kind" IS 'single = un vehículo; bulk = borrado por lotes (Etapa 8); legacy = adopción de los USA que ya estaban borrados antes de la papelera (Etapa 6).';
COMMENT ON COLUMN "public"."trash_batches"."purge_after" IS 'created_at + 30 días, salvo los lotes legacy (Etapa 6): greatest(deleted_at, now()) + 30 días.';
COMMENT ON COLUMN "public"."trash_batches"."links" IS 'Vínculos con el lead cortados al entrar (vehicle_leads, reserved_for_lead_id, opportunities.vehicle_id — §2.4), con su estado anterior, para intentar rehacerlos al restaurar (§8.3).';
COMMENT ON COLUMN "public"."trash_batches"."summary" IS 'Identidad de cada raíz del lote (origen, id, lote/VIN/placa/título) y conteos por tabla hija. Nunca costos. Es lo que sobrevive después de que la purga borra las filas de verdad.';

ALTER TABLE "public"."trash_batches"
    ADD CONSTRAINT "trash_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id"),
    ADD CONSTRAINT "trash_batches_restored_by_fkey" FOREIGN KEY ("restored_by") REFERENCES "public"."profiles"("id"),
    ADD CONSTRAINT "trash_batches_purged_by_fkey" FOREIGN KEY ("purged_by") REFERENCES "public"."profiles"("id");

CREATE INDEX IF NOT EXISTS "idx_trash_batches_created_by" ON "public"."trash_batches" USING "btree" ("created_by");

ALTER TABLE "public"."trash_batches" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trash_batches: admin/owner leen todo, asesor lo suyo" ON "public"."trash_batches" FOR SELECT TO "authenticated" USING (
  ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))
  OR ("created_by" = "auth"."uid"())
);

GRANT ALL ON TABLE "public"."trash_batches" TO "authenticated";
GRANT ALL ON TABLE "public"."trash_batches" TO "service_role";

-- Tabla nueva ⇒ pg_default_acl le suma "anon" al ACL por default
-- (docs/ESTADO.md). La RLS de arriba ya la deja sin filas para leer como
-- anon (no hay policy para ese rol) y sin ninguna fila para escribir (no hay
-- policy de INSERT/UPDATE/DELETE para nadie), pero se revoca explícito para
-- no sumar otra fila a esa deuda — mismo patrón que 20260917190000
-- (quote_card_template_versions) y 20260917160000 (china_commission_rates).
REVOKE ALL ON TABLE "public"."trash_batches" FROM "anon";

-- -----------------------------------------------------------------------------
-- 2. storage_gc_queue
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "public"."storage_gc_queue" (
    "id"         "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "bucket"     "text" NOT NULL,
    "path"       "text" NOT NULL,
    "batch_id"   "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "attempts"   integer DEFAULT 0 NOT NULL,
    "last_error" "text",
    CONSTRAINT "storage_gc_queue_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "storage_gc_queue_bucket_path_uq" UNIQUE ("bucket", "path")
);

ALTER TABLE "public"."storage_gc_queue" OWNER TO "postgres";

COMMENT ON TABLE "public"."storage_gc_queue" IS 'Cola de objetos de storage a borrar por la purga de un lote (docs/papelera-vehiculos.md §4.1, §6.1). La escriben, dentro de la misma transacción que borra las filas, las RPC de purga (Etapa 7); la procesa la edge function trash-storage-gc, que recuenta con storage_object_refcount antes de borrar por la API. Sin RLS de escritura ni de lectura para nadie salvo service_role: es un detalle interno de la purga, no algo que un usuario autenticado tenga que ver. UNIQUE(bucket, path): un objeto compartido por varias filas se encola una sola vez (ON CONFLICT DO NOTHING).';
COMMENT ON COLUMN "public"."storage_gc_queue"."batch_id" IS 'De qué lote salió la entrada. Sin FK a trash_batches: los lotes nunca se borran (§3), así que no hay nada que este FK tuviera que proteger, y la cola es un detalle de mantenimiento que no necesita bloquear ni heredar el ciclo de vida del lote.';
COMMENT ON COLUMN "public"."storage_gc_queue"."attempts" IS 'Cuántas veces trash-storage-gc intentó procesar esta entrada. §6.3: sólo se procesan entradas con más de una hora en la cola, para darle margen a una subida concurrente del mismo contenido.';

CREATE INDEX IF NOT EXISTS "idx_storage_gc_queue_created_at" ON "public"."storage_gc_queue" USING "btree" ("created_at");

ALTER TABLE "public"."storage_gc_queue" ENABLE ROW LEVEL SECURITY;

-- Sin ninguna política, a propósito (ver cabecera): ni authenticated ni anon
-- tienen forma de pasar la RLS, así que quedan sin acceso pase lo que pase
-- con el GRANT de tabla. service_role bypasea RLS (rol con BYPASSRLS) y no
-- necesita ninguna política para leer/escribir.
REVOKE ALL ON TABLE "public"."storage_gc_queue" FROM "authenticated";
REVOKE ALL ON TABLE "public"."storage_gc_queue" FROM "anon";
GRANT ALL ON TABLE "public"."storage_gc_queue" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Columnas nuevas en las cuatro raíces (§2.1) — todas nacen en NULL
-- -----------------------------------------------------------------------------

-- vehicles: ya tiene deleted_at/deleted_by (mecanismo actual de USA). Sólo
-- falta trash_batch_id.
ALTER TABLE "public"."vehicles"
    ADD COLUMN IF NOT EXISTS "trash_batch_id" "uuid";

COMMENT ON COLUMN "public"."vehicles"."trash_batch_id" IS 'De qué lote de trash_batches es parte, si está en la papelera. Etapa 2: columna sin escritor todavía — nace NULL en todas las filas, incluidas las que ya tenían deleted_at IS NOT NULL antes de este documento (el legado, adoptado recién en la Etapa 6). docs/papelera-vehiculos.md §2.1/§3.';

ALTER TABLE "public"."vehicles"
    ADD CONSTRAINT "vehicles_trash_batch_id_fkey" FOREIGN KEY ("trash_batch_id") REFERENCES "public"."trash_batches"("id") ON DELETE RESTRICT;

-- NOT VALID: la base ya tiene vehículos USA con deleted_at IS NOT NULL de
-- antes de este documento (§0.1) y trash_batch_id nace NULL en todas las
-- filas — validar de una violaría el CHECK contra ese legado. Se valida en
-- la Etapa 6, después de envolverlo en lotes `legacy`.
ALTER TABLE "public"."vehicles"
    ADD CONSTRAINT "vehicles_trash_pair_chk" CHECK ((("deleted_at" IS NULL) = ("trash_batch_id" IS NULL))) NOT VALID;

-- catalog_vehicles (China)
ALTER TABLE "public"."catalog_vehicles"
    ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "deleted_by" "uuid",
    ADD COLUMN IF NOT EXISTS "trash_batch_id" "uuid";

COMMENT ON COLUMN "public"."catalog_vehicles"."deleted_at" IS 'NULL = vivo. No NULL = en la papelera (docs/papelera-vehiculos.md §2.1). Etapa 2: columna sin escritor ni lector todavía.';
COMMENT ON COLUMN "public"."catalog_vehicles"."deleted_by" IS 'Quién lo mandó a la papelera.';
COMMENT ON COLUMN "public"."catalog_vehicles"."trash_batch_id" IS 'De qué lote de trash_batches es parte, si está en la papelera.';

ALTER TABLE "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id"),
    ADD CONSTRAINT "catalog_vehicles_trash_batch_id_fkey" FOREIGN KEY ("trash_batch_id") REFERENCES "public"."trash_batches"("id") ON DELETE RESTRICT,
    ADD CONSTRAINT "catalog_vehicles_trash_pair_chk" CHECK ((("deleted_at" IS NULL) = ("trash_batch_id" IS NULL)));

-- office_vehicles (Oficina)
ALTER TABLE "public"."office_vehicles"
    ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "deleted_by" "uuid",
    ADD COLUMN IF NOT EXISTS "trash_batch_id" "uuid";

COMMENT ON COLUMN "public"."office_vehicles"."deleted_at" IS 'NULL = vivo. No NULL = en la papelera (docs/papelera-vehiculos.md §2.1). Etapa 2: columna sin escritor ni lector todavía.';
COMMENT ON COLUMN "public"."office_vehicles"."deleted_by" IS 'Quién lo mandó a la papelera.';
COMMENT ON COLUMN "public"."office_vehicles"."trash_batch_id" IS 'De qué lote de trash_batches es parte, si está en la papelera.';

ALTER TABLE "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id"),
    ADD CONSTRAINT "office_vehicles_trash_batch_id_fkey" FOREIGN KEY ("trash_batch_id") REFERENCES "public"."trash_batches"("id") ON DELETE RESTRICT,
    ADD CONSTRAINT "office_vehicles_trash_pair_chk" CHECK ((("deleted_at" IS NULL) = ("trash_batch_id" IS NULL)));

-- quotes — no tiene un padre único (hasta dos anclas): es raíz por
-- derecho propio (§2.1).
ALTER TABLE "public"."quotes"
    ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone,
    ADD COLUMN IF NOT EXISTS "deleted_by" "uuid",
    ADD COLUMN IF NOT EXISTS "trash_batch_id" "uuid";

COMMENT ON COLUMN "public"."quotes"."deleted_at" IS 'NULL = vivo. No NULL = en la papelera (docs/papelera-vehiculos.md §2.1). Una cotización entra al lote de su vehículo si alguna de sus anclas propias (vehicle_id / catalog_vehicle_id / office_vehicle_id según import_source) está entre las raíces del lote y, hecho el lote, no le queda ninguna ancla propia viva — regla de la ancla propia, §2.1. Etapa 2: columna sin escritor ni lector todavía.';
COMMENT ON COLUMN "public"."quotes"."deleted_by" IS 'Quién mandó a la papelera el lote del que esta cotización terminó siendo parte.';
COMMENT ON COLUMN "public"."quotes"."trash_batch_id" IS 'De qué lote de trash_batches es parte, si está en la papelera.';

ALTER TABLE "public"."quotes"
    ADD CONSTRAINT "quotes_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id"),
    ADD CONSTRAINT "quotes_trash_batch_id_fkey" FOREIGN KEY ("trash_batch_id") REFERENCES "public"."trash_batches"("id") ON DELETE RESTRICT,
    ADD CONSTRAINT "quotes_trash_pair_chk" CHECK ((("deleted_at" IS NULL) = ("trash_batch_id" IS NULL)));

-- -----------------------------------------------------------------------------
-- 4. Índices parciales — la clave que la purga usa (§3)
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS "idx_vehicles_trash_batch" ON "public"."vehicles" USING "btree" ("trash_batch_id") WHERE ("trash_batch_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_trash_batch" ON "public"."catalog_vehicles" USING "btree" ("trash_batch_id") WHERE ("trash_batch_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "idx_office_vehicles_trash_batch" ON "public"."office_vehicles" USING "btree" ("trash_batch_id") WHERE ("trash_batch_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "idx_quotes_trash_batch" ON "public"."quotes" USING "btree" ("trash_batch_id") WHERE ("trash_batch_id" IS NOT NULL);
