-- =============================================================================
-- 20260918160000 — La purga de la papelera (etapa 7)
-- -----------------------------------------------------------------------------
-- Etapa 7 de docs/papelera-vehiculos.md §11. Es la PRIMERA etapa que borra
-- filas y objetos de verdad. Y sin embargo, al terminar, **en producción no se
-- purga nada**: los dos jobs de `pg_cron` se crean INACTIVOS y la fase B ni
-- siquiera puede dispararse sin dos secretos de `vault` que esta migración no
-- carga. Prenderla es una decisión del dueño, igual que las subastas de
-- `20260802130003` — ver «CÓMO SE PRENDE» al final de esta cabecera.
--
-- QUÉ ENTRA
--   1. CHAT (§6.4). `chat_messages_payload_chk` se relaja para `kind =
--      'vehicle'` y `'quote'` (la referencia puede ser NULL: «ficha de un
--      registro que ya no existe») y los dos FK pasan de `RESTRICT` a
--      `SET NULL`. Un trigger BEFORE INSERT nuevo
--      (`chat_messages_require_ficha_ref`) sigue exigiendo la referencia al
--      CREAR la ficha: lo que el CHECK ya no puede expresar.
--   2. `storage_path_from_public_url` + `storage_object_refcount` (§4.1/§4.2):
--      «quién referencia un objeto» se define UNA vez, en SQL, y lo usan tanto
--      los `cleanupOrphan*` de las actions como la purga.
--   3. `_trash_purge_one`, `trash_purge_due`, `trash_purge_batch` (§6.2/§6.3).
--   4. `trash_storage_gc_dispatch` — el disparador de la edge function
--      `supabase/functions/trash-storage-gc` (fase B).
--   5. Los dos jobs de `pg_cron`, CREADOS INACTIVOS.
--
-- DOS FASES, PORQUE STORAGE NO SE BORRA POR SQL (§6.1). Borrar de
-- `storage.objects` con SQL deja el archivo en el backend (huérfano y
-- facturado); los objetos se borran por la API, y la API no puede participar
-- de una transacción de varias sentencias. Así que:
--   · Fase A (SQL, `trash_purge_due`): encola las rutas en `storage_gc_queue`
--     y borra las filas, atómicamente.
--   · Fase B (edge function `trash-storage-gc`): toma la cola, RECUENTA con
--     `storage_object_refcount` y recién ahí borra el objeto por la API.
-- Es la misma división que `avatar-gc`: la verdad está en las filas, y el
-- barrido de objetos es posterior, idempotente y tolerante.
--
-- EL REFCOUNT MANDA. `uploadImageByHash` (`src/lib/images/uploads.ts`) nombra
-- los objetos por hash de contenido, así que DOS REGISTROS PUEDEN COMPARTIR UN
-- OBJETO. Un objeto referenciado por una fila viva —de otro vehículo, de otro
-- lote de la papelera, o subido hace un rato— NO se borra: la fase B saca la
-- entrada de la cola sin tocar el archivo. Contar de más cuesta un objeto en
-- un bucket; contar de menos cuesta la foto de otra ficha o un DUI. Por eso
-- `storage_object_refcount` cuenta TODAS las filas, incluidas las de la
-- papelera y las borradas suave (§4.2).
--
-- ORDEN DE PURGA (§6.2), tal cual: las COTIZACIONES antes que los vehículos.
-- `quotes.vehicle_id` es `NO ACTION` (borrar el vehículo primero abortaría), y
-- `quotes.{catalog,office}_vehicle_id` son `SET NULL`, que sobre una final
-- reventaría `quotes_final_requires_vehicle` con un `23514` confuso. Después
-- vehicles, catalog_vehicles, office_vehicles; sus hijos se van por el
-- `CASCADE` de su padre — la purga NUNCA selecciona hijos por `deleted_at`.
--
-- IDEMPOTENCIA (§6.3). Correr dos veces no rompe: la segunda no encuentra
-- lotes `trashed` vencidos. Dos corridas a la vez tampoco: `for update skip
-- locked`. Caerse a la mitad de un lote lo revierte ENTERO (subtransacción por
-- lote) —ni filas borradas ni entradas encoladas—, suma `purge_attempts`,
-- guarda `purge_error` y sigue con el siguiente; al tercer intento fallido
-- notifica al dueño. Nunca queda un lote a medio purgar.
--
-- LO QUE LA PURGA SE NIEGA A BORRAR (§6.4). Antes de tocar nada verifica tres
-- invariantes que «no deberían poder fallar», porque la entrada a la papelera
-- ya las cubre (§7) — son cinturón, no regla. Si alguna falla, el lote queda
-- entero y con el motivo escrito en `purge_error`:
--   · una cotización del lote con comprobante emitido (`quote_invoices`);
--   · una cotización o una oportunidad de AFUERA del lote apuntando a un
--     vehículo del lote por un FK `NO ACTION`;
--   · una cotización final de afuera que se quedaría sin ninguna ancla viva
--     después del `SET NULL`.
--
-- AUDITORÍA (§6.5). Una fila `vehicle_purged` por raíz, con `actor_id` NULL
-- cuando la corre el job, `old_data` = identidad mínima (origen, título,
-- lote/VIN/placa), `batch_id` y conteos por hija. Sin costos. El lote
-- sobrevive en `trash_batches` con `status = 'purged'`: es la constancia de
-- qué se borró.
--
-- PERMISOS (§10). `trash_purge_due` es del job (`GRANT` sólo a `service_role`,
-- como `web_purge_old_events`). `trash_purge_batch` —vaciar antes de tiempo—
-- es SÓLO DEL DUEÑO: el admin manda a la papelera y restaura, pero no se
-- saltea la retención, porque los 30 días existen para cubrir el error de
-- quien más borra.
--
-- QUÉ NO ENTRA: el borrado por lotes (`trash_bulk_candidates` + su UI) es la
-- etapa 8.
--
-- -----------------------------------------------------------------------------
-- CÓMO SE PRENDE (decisión del dueño, NO de esta migración)
-- -----------------------------------------------------------------------------
-- 1. Medir primero qué se llevaría la primera corrida:
--
--      select b.id, b.kind, b.created_at, b.purge_after, b.note,
--             jsonb_array_length(coalesce(b.summary->'roots', '[]'::jsonb)) as raices,
--             (select count(*) from public.vehicles         v where v.trash_batch_id = b.id) as usa,
--             (select count(*) from public.catalog_vehicles c where c.trash_batch_id = b.id) as china,
--             (select count(*) from public.office_vehicles  o where o.trash_batch_id = b.id) as oficina,
--             (select count(*) from public.quotes           q where q.trash_batch_id = b.id) as cotizaciones
--        from public.trash_batches b
--       where b.status = 'trashed'
--         and b.purge_after <= now()
--       order by b.purge_after;
--
--    Cero filas = prender el job no borra nada todavía. Si hay filas, conviene
--    que la primera en vencerse sea UN lote chico y conocido (§11, nota de la
--    etapa 7): un vehículo de prueba mandado a la papelera a propósito.
--
-- 2. Cargar los dos secretos de `vault` para la fase B (sin ellos el job de
--    storage no dispara nada y los objetos quedan en el bucket, con las filas
--    ya borradas):
--
--      select vault.create_secret('https://<ref>.supabase.co/functions/v1/trash-storage-gc',
--                                 'trash_storage_gc_url');
--      select vault.create_secret('<service role key>', 'trash_storage_gc_secret');
--
-- 3. Recién entonces, y de a uno:
--
--      select cron.alter_job((select jobid from cron.job where jobname = 'papelera-purgar'),
--                            active := true);
--      select cron.alter_job((select jobid from cron.job where jobname = 'papelera-storage-gc'),
--                            active := true);
--
--    Para apagarlos, lo mismo con `active := false`.
--
-- HORARIOS: pg_cron interpreta en UTC; Bolivia es UTC−4. 07:00/07:10 UTC ya
-- son de `web` (`20260911100000`); la purga va 07:30 y el barrido de storage
-- 07:45 (03:30 y 03:45 Bolivia), escalonados detrás de ellos y con 15 minutos
-- de margen para que la fase A haya terminado de encolar.
--
-- REVERSIÓN: dejar los jobs inactivos (que es como nacen). Revertir el resto
-- es `drop function` de las cinco nuevas y volver los dos FK de chat a
-- `RESTRICT` con el CHECK viejo — posible sólo mientras ninguna ficha tenga ya
-- la referencia en NULL.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Chat: el CHECK se relaja y los dos FK pasan a SET NULL (§6.4)
-- -----------------------------------------------------------------------------
-- Esto REEMPLAZA, sólo para vehículo y cotización, el `RESTRICT` que eligió
-- docs/DECISIONES.md 2026-09-04 («Esquema de chat interno»). Aquella entrada
-- descartó `SET NULL` porque reventaba contra este mismo CHECK, y `CASCADE`
-- porque reescribía la conversación. Con el CHECK relajado el primer motivo
-- desaparece, y el segundo nunca aplicó: el mensaje QUEDA, sólo se queda sin
-- ficha. Lo que sí aplica, y es nuevo, es que con `RESTRICT` un vehículo que
-- alguna vez pasó por el chat NO SE PODRÍA PURGAR JAMÁS —el FK mira todas las
-- filas, también las borradas suave— y la política de retención no tiene una
-- excepción para «lo que alguien compartió una vez en una conversación».
-- `event_id`/`task_id` NO se tocan: sus dueños no se purgan.

ALTER TABLE "public"."chat_messages" DROP CONSTRAINT "chat_messages_payload_chk";

ALTER TABLE "public"."chat_messages"
  ADD CONSTRAINT "chat_messages_payload_chk" CHECK (
       (("kind" = 'text'::"text")    AND ("body" IS NOT NULL) AND ("btrim"("body") <> ''::"text") AND ("event_id" IS NULL)     AND ("task_id" IS NULL)     AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL)     AND ("quote_id" IS NULL))
    OR (("kind" = 'event'::"text")   AND ("body" IS NULL)     AND ("event_id" IS NOT NULL) AND ("task_id" IS NULL)     AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL)     AND ("quote_id" IS NULL))
    OR (("kind" = 'task'::"text")    AND ("body" IS NULL)     AND ("event_id" IS NULL)     AND ("task_id" IS NOT NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL)     AND ("quote_id" IS NULL))
    OR (("kind" = 'vehicle'::"text") AND ("body" IS NULL)     AND ("event_id" IS NULL)     AND ("task_id" IS NULL)                                AND ("lead_id" IS NULL)     AND ("quote_id" IS NULL))
    OR (("kind" = 'lead'::"text")    AND ("body" IS NULL)     AND ("event_id" IS NULL)     AND ("task_id" IS NULL)     AND ("vehicle_id" IS NULL) AND ("lead_id" IS NOT NULL) AND ("quote_id" IS NULL))
    OR (("kind" = 'quote'::"text")   AND ("body" IS NULL)     AND ("event_id" IS NULL)     AND ("task_id" IS NULL)     AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL))
  );

ALTER TABLE "public"."chat_messages" DROP CONSTRAINT "chat_messages_vehicle_id_fkey";
ALTER TABLE "public"."chat_messages"
  ADD CONSTRAINT "chat_messages_vehicle_id_fkey" FOREIGN KEY ("vehicle_id")
  REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."chat_messages" DROP CONSTRAINT "chat_messages_quote_id_fkey";
ALTER TABLE "public"."chat_messages"
  ADD CONSTRAINT "chat_messages_quote_id_fkey" FOREIGN KEY ("quote_id")
  REFERENCES "public"."quotes"("id") ON DELETE SET NULL;

COMMENT ON COLUMN "public"."chat_messages"."vehicle_id" IS 'Ficha de vehículo embebida. ON DELETE SET NULL desde 20260918160000 (papelera, etapa 7): cuando la purga borra el vehículo el mensaje QUEDA y la ficha se pinta huérfana («Vehículo eliminado», MessageCard). NULL con kind = ''vehicle'' significa exactamente eso — nunca «se insertó sin referencia»: eso lo sigue impidiendo trg_chat_messages_require_ficha_ref.';
COMMENT ON COLUMN "public"."chat_messages"."quote_id" IS 'Ídem chat_messages.vehicle_id: SET NULL en la purga, ficha huérfana («Cotización eliminada»).';

-- El CHECK ya no puede exigir la referencia al INSERTAR (tiene que admitir el
-- NULL que va a escribir el SET NULL), así que la exigencia se muda a un
-- trigger. Sin esto, la policy de INSERT (`vehicle_id IS NULL OR
-- can_see_vehicle_directly(...)`) dejaría crear una ficha vacía a mano.
CREATE OR REPLACE FUNCTION "public"."chat_messages_require_ficha_ref"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.kind = 'vehicle' and new.vehicle_id is null then
    raise exception 'Una ficha de vehículo necesita el vehículo.' using errcode = '23514';
  end if;
  if new.kind = 'quote' and new.quote_id is null then
    raise exception 'Una ficha de cotización necesita la cotización.' using errcode = '23514';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."chat_messages_require_ficha_ref"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."chat_messages_require_ficha_ref"() IS 'BEFORE INSERT en chat_messages: una ficha de vehículo/cotización NACE con su referencia. Lo hacía chat_messages_payload_chk hasta 20260918160000, que tuvo que relajarlo para que la purga pudiera hacer SET NULL (docs/papelera-vehiculos.md §6.4). Sólo INSERT: el UPDATE que pone NULL es el del FK, y ese tiene que pasar.';

REVOKE ALL ON FUNCTION "public"."chat_messages_require_ficha_ref"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."chat_messages_require_ficha_ref"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."chat_messages_require_ficha_ref"() TO "service_role";

DROP TRIGGER IF EXISTS "trg_chat_messages_require_ficha_ref" ON "public"."chat_messages";
CREATE TRIGGER "trg_chat_messages_require_ficha_ref"
  BEFORE INSERT ON "public"."chat_messages"
  FOR EACH ROW EXECUTE FUNCTION "public"."chat_messages_require_ficha_ref"();

-- -----------------------------------------------------------------------------
-- 2. El mapa de referencias de storage, en un solo lugar (§4.1, §4.2)
-- -----------------------------------------------------------------------------

-- Gemela SQL de `bucketPathFromPublicUrl` (src/lib/images/uploads.ts): de la
-- URL pública al path dentro del bucket, o NULL si la URL no es de ese bucket
-- (una foto de Copart, p. ej., que no hay que tocar nunca). Sin LIKE: `_` es
-- comodín y los paths son `{sha256}.{ext}`.
CREATE OR REPLACE FUNCTION "public"."storage_path_from_public_url"("p_bucket" "text", "p_url" "text")
 RETURNS "text"
 LANGUAGE "sql"
 IMMUTABLE
 SET "search_path" TO 'public'
AS $$
  select case
    when p_url is null or p_bucket is null then null
    when strpos(p_url, '/storage/v1/object/public/' || p_bucket || '/') = 0 then null
    else nullif(
      split_part(
        substr(p_url,
               strpos(p_url, '/storage/v1/object/public/' || p_bucket || '/')
                 + length('/storage/v1/object/public/' || p_bucket || '/')),
        '?', 1),
      '')
  end;
$$;

ALTER FUNCTION "public"."storage_path_from_public_url"("text", "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."storage_path_from_public_url"("text", "text") IS 'De la URL pública de un objeto al path dentro de `p_bucket`, o NULL si la URL no pertenece a ese bucket. Gemela SQL de bucketPathFromPublicUrl (src/lib/images/uploads.ts): las tablas de imágenes guardan la URL entera, y tanto el refcount como la purga razonan por path.';

REVOKE ALL ON FUNCTION "public"."storage_path_from_public_url"("text", "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."storage_path_from_public_url"("text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."storage_path_from_public_url"("text", "text") TO "service_role";

-- El mapa. Un bucket sin entrada es un ERROR, no un cero: devolver 0 para algo
-- que no se sabe contar es exactamente cómo se borra una foto compartida.
CREATE OR REPLACE FUNCTION "public"."storage_object_refcount"("p_bucket" "text", "p_path" "text")
 RETURNS integer
 LANGUAGE "plpgsql"
 STABLE
 SECURITY DEFINER
 SET "search_path" TO 'public'
AS $$
declare
  v_n integer;
begin
  if p_path is null or p_path = '' then
    raise exception 'storage_object_refcount: hace falta un path.';
  end if;

  case p_bucket
    when 'catalog' then
      select count(*) into v_n from public.catalog_vehicle_images
       where public.storage_path_from_public_url('catalog', url) = p_path;
    when 'office' then
      select count(*) into v_n from public.office_vehicle_images
       where public.storage_path_from_public_url('office', url) = p_path;
    when 'catalog-files' then
      select count(*) into v_n from public.catalog_vehicle_files
       where storage_path = p_path;
    when 'vehicle-files' then
      select (select count(*) from public.vehicle_documents where storage_path = p_path)
           + (select count(*) from public.vehicle_expenses  where receipt_storage_path = p_path)
        into v_n;
    when 'quote-files' then
      select (select count(*) from public.quote_attachments where storage_path = p_path)
           + (select count(*) from public.quote_invoices   where storage_path = p_path)
        into v_n;
    else
      raise exception 'storage_object_refcount: el bucket % no está en el mapa de referencias (docs/papelera-vehiculos.md §4.2). Decidí quién lo referencia antes de barrerlo.', p_bucket;
  end case;

  return v_n;
end;
$$;

ALTER FUNCTION "public"."storage_object_refcount"("text", "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."storage_object_refcount"("text", "text") IS 'Cuántas filas de public referencian todavía el objeto `p_bucket/p_path` (docs/papelera-vehiculos.md §4.2). El mapa vive acá y en ningún otro lado: lo usan los cleanupOrphan* de las actions (capa 3 de CLAUDE.md) y la edge function trash-storage-gc antes de borrar (capa 4). Cuenta TODAS las filas —las de otros lotes de la papelera, que pueden restaurarse, y las borradas suave, que siguen siendo evidencia—: conservador a propósito, porque equivocarse para arriba cuesta un objeto de más y para abajo una foto rota o un DUI perdido. SECURITY DEFINER para que el conteo no dependa de que una policy de lectura siga abierta. Un bucket fuera del mapa levanta excepción, nunca devuelve 0.';

REVOKE ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."storage_object_refcount"("text", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. _trash_purge_one — un lote, en el orden del §6.2
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."_trash_purge_one"("p_batch_id" "uuid", "p_actor" "uuid" DEFAULT NULL)
 RETURNS "jsonb"
 LANGUAGE "plpgsql"
 SECURITY DEFINER
 SET "search_path" TO 'public'
AS $$
declare
  v_batch    public.trash_batches;
  v_now      timestamptz := now();
  v_usa      uuid[];
  v_china    uuid[];
  v_oficina  uuid[];
  v_quotes   uuid[];
  v_detail   text;
  v_queued   integer := 0;
  v_root     record;
  v_deleted  jsonb;
begin
  -- 1. El lote, o salir. `skip locked`: si otro proceso lo tiene (cron y dueño
  --    a la vez), éste lo saltea en vez de esperarlo, y cuando vuelva a
  --    mirarlo el status ya no va a ser 'trashed'.
  select * into v_batch
    from public.trash_batches
   where id = p_batch_id and status = 'trashed'
   for update skip locked;
  if not found then
    return jsonb_build_object('batch_id', p_batch_id, 'purged', false,
                              'reason', 'no_esta_en_la_papelera');
  end if;

  -- p_actor NULL = el job: respeta la retención. El dueño (p_actor no nulo)
  -- puede vaciar antes de tiempo (§10).
  if p_actor is null and v_batch.purge_after > v_now then
    return jsonb_build_object('batch_id', p_batch_id, 'purged', false,
                              'reason', 'todavia_no_vence',
                              'purge_after', v_batch.purge_after);
  end if;

  select coalesce(array_agg(id), '{}') into v_usa
    from public.vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_china
    from public.catalog_vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_oficina
    from public.office_vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_quotes
    from public.quotes where trash_batch_id = p_batch_id;

  -- 2. Invariantes que no deberían poder fallar (§6.4). Si fallan, error y el
  --    lote queda entero: la purga no decide por su cuenta qué sacrificar.
  select string_agg(distinct format('%s-%s', qi.series, qi.number), ', ' order by format('%s-%s', qi.series, qi.number))
    into v_detail
    from public.quote_invoices qi
   where qi.quote_id = any(v_quotes);
  if v_detail is not null then
    raise exception 'El lote % tiene cotizaciones con comprobante emitido (%). Una cotización con comprobante no entra a la papelera (docs/papelera-vehiculos.md §7); si llegó igual, resolvelo a mano antes de purgar.',
      p_batch_id, v_detail;
  end if;

  -- Una cotización de AFUERA del lote apuntando por vehicle_id (NO ACTION) a
  -- un USA del lote: el DELETE abortaría con un 23503 ilegible.
  select string_agg(distinct q.id::text, ', ' order by q.id::text) into v_detail
    from public.quotes q
   where q.vehicle_id = any(v_usa)
     and q.trash_batch_id is distinct from p_batch_id;
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las cotizaciones % siguen ancladas a un vehículo del lote y no son parte de él (quotes.vehicle_id es NO ACTION).',
      p_batch_id, v_detail;
  end if;

  -- Ídem opportunities.vehicle_id (NO ACTION). Al entrar a la papelera se
  -- cortan (§2.4); una oportunidad creada DESPUÉS sobre el vehículo escondido
  -- no pasa por ahí.
  select string_agg(distinct o.id::text, ', ' order by o.id::text) into v_detail
    from public.opportunities o
   where o.vehicle_id = any(v_usa);
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las oportunidades % siguen apuntando a un vehículo del lote (opportunities.vehicle_id es NO ACTION). Desvinculalas primero.',
      p_batch_id, v_detail;
  end if;

  -- Una cotización FINAL de afuera que se quedaría sin ninguna ancla viva
  -- después del SET NULL: reventaría quotes_final_requires_vehicle (23514).
  select string_agg(distinct q.id::text, ', ' order by q.id::text) into v_detail
    from public.quotes q
   where q.trash_batch_id is distinct from p_batch_id
     and q.kind = 'final'
     and (q.catalog_vehicle_id = any(v_china) or q.office_vehicle_id = any(v_oficina))
     and not (
       (q.import_source = 'china' and (
            (q.catalog_vehicle_id is not null and not (q.catalog_vehicle_id = any(v_china)))
         or (q.office_vehicle_id  is not null and not (q.office_vehicle_id  = any(v_oficina)))))
       or (q.import_source = 'office'
           and q.office_vehicle_id is not null
           and not (q.office_vehicle_id = any(v_oficina)))
     );
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las cotizaciones finales % se quedarían sin ningún vehículo (quotes_final_requires_vehicle).',
      p_batch_id, v_detail;
  end if;

  -- 3. Encolar storage ANTES de borrar (§4.1, capa 4 reubicada). El encolado y
  --    el DELETE son atómicos: o quedan las dos cosas, o ninguna. Las fotos de
  --    USA (`vehicles.image_url…image_url_5`) son URLs externas de Copart y no
  --    se encolan nunca — no hay bucket que barrer. Los comprobantes tampoco:
  --    una cotización con comprobante no llega hasta acá (invariante 2).
  with encolables as (
    select 'catalog'::text as bucket,
           public.storage_path_from_public_url('catalog', i.url) as path
      from public.catalog_vehicle_images i
     where i.catalog_vehicle_id = any(v_china)
    union all
    select 'office',
           public.storage_path_from_public_url('office', i.url)
      from public.office_vehicle_images i
     where i.office_vehicle_id = any(v_oficina)
    union all
    select 'catalog-files', f.storage_path
      from public.catalog_vehicle_files f
     where f.catalog_vehicle_id = any(v_china)
    union all
    select 'vehicle-files', d.storage_path
      from public.vehicle_documents d
     where d.vehicle_id = any(v_usa)
    union all
    select 'vehicle-files', e.receipt_storage_path
      from public.vehicle_expenses e
     where e.vehicle_id = any(v_usa)
    union all
    select 'quote-files', a.storage_path
      from public.quote_attachments a
     where a.quote_id = any(v_quotes)
  ), encoladas as (
    insert into public.storage_gc_queue (bucket, path, batch_id)
    select distinct bucket, path, p_batch_id
      from encolables
     where path is not null and path <> ''
    on conflict (bucket, path) do nothing
    returning 1
  )
  select count(*) into v_queued from encoladas;

  -- 4. Auditoría (§6.5): una fila por raíz, con la identidad mínima y los
  --    conteos por hija. Sin costos. Va ANTES del DELETE, para poder leer la
  --    fila que está por desaparecer.
  for v_root in
    select id, name as label, platform::text as platform, lot, vin from public.vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'vehicles', v_root.id, jsonb_build_object(
      'origin', 'usa', 'batch_id', p_batch_id, 'name', v_root.label,
      'platform', v_root.platform, 'lot', v_root.lot, 'vin', v_root.vin,
      'counts', jsonb_build_object(
        'quotes',        (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.vehicle_id = v_root.id),
        'payments',      (select count(*) from public.vehicle_payments      where vehicle_id = v_root.id),
        'expenses',      (select count(*) from public.vehicle_expenses      where vehicle_id = v_root.id),
        'documents',     (select count(*) from public.vehicle_documents     where vehicle_id = v_root.id),
        'follow_ups',    (select count(*) from public.vehicle_follow_ups    where vehicle_id = v_root.id),
        'reservations',  (select count(*) from public.vehicle_reservations  where vehicle_id = v_root.id),
        'state_history', (select count(*) from public.vehicle_state_history where vehicle_id = v_root.id),
        'shipments',     (select count(*) from public.shipment_vehicles     where vehicle_id = v_root.id),
        'customs',       (select count(*) from public.customs_declaration_vehicles where vehicle_id = v_root.id),
        'interests',     (select count(*) from public.vehicle_interests     where vehicle_id = v_root.id))));
  end loop;

  for v_root in
    select id, description as label, brand from public.catalog_vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'catalog_vehicles', v_root.id, jsonb_build_object(
      'origin', 'china', 'batch_id', p_batch_id, 'description', v_root.label, 'brand', v_root.brand,
      'counts', jsonb_build_object(
        'quotes', (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.catalog_vehicle_id = v_root.id),
        'images', (select count(*) from public.catalog_vehicle_images where catalog_vehicle_id = v_root.id),
        'files',  (select count(*) from public.catalog_vehicle_files  where catalog_vehicle_id = v_root.id))));
  end loop;

  for v_root in
    select id, title as label, plate, vin from public.office_vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'office_vehicles', v_root.id, jsonb_build_object(
      'origin', 'oficina', 'batch_id', p_batch_id, 'title', v_root.label,
      'plate', v_root.plate, 'vin', v_root.vin,
      'counts', jsonb_build_object(
        'quotes', (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.office_vehicle_id = v_root.id),
        'images', (select count(*) from public.office_vehicle_images where office_vehicle_id = v_root.id))));
  end loop;

  -- 5. Borrar, en el orden del §6.2. Los hijos se van por el CASCADE de su
  --    padre: la purga nunca selecciona hijos por deleted_at.
  delete from public.quotes           where trash_batch_id = p_batch_id;
  delete from public.vehicles         where trash_batch_id = p_batch_id;
  delete from public.catalog_vehicles where trash_batch_id = p_batch_id;
  delete from public.office_vehicles  where trash_batch_id = p_batch_id;

  update public.trash_batches
     set status = 'purged', purged_at = v_now, purged_by = p_actor, purge_error = null
   where id = p_batch_id;

  v_deleted := jsonb_build_object(
    'usa',     coalesce(array_length(v_usa, 1), 0),
    'china',   coalesce(array_length(v_china, 1), 0),
    'oficina', coalesce(array_length(v_oficina, 1), 0),
    'quotes',  coalesce(array_length(v_quotes, 1), 0));

  return jsonb_build_object('batch_id', p_batch_id, 'purged', true,
                            'deleted', v_deleted, 'queued_objects', v_queued);
end;
$$;

ALTER FUNCTION "public"."_trash_purge_one"("uuid", "uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."_trash_purge_one"("uuid", "uuid") IS 'Purga UN lote en el orden del docs/papelera-vehiculos.md §6.2: toma el lote con `for update skip locked`, verifica los invariantes del §6.4, encola en storage_gc_queue todo objeto que referencian sus filas, escribe la auditoría (vehicle_purged, una por raíz) y recién entonces borra — cotizaciones PRIMERO (quotes.vehicle_id es NO ACTION y el SET NULL de las otras dos anclas reventaría el CHECK de final). p_actor NULL = el job, y entonces respeta purge_after; no nulo = el dueño vaciando antes de tiempo (§10). No borra ningún objeto de storage: eso es la fase B (trash-storage-gc). Interna: sin GRANT: se llega por trash_purge_due (job) o trash_purge_batch (dueño).';

REVOKE ALL ON FUNCTION "public"."_trash_purge_one"("uuid", "uuid") FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 4. trash_purge_due — el job (§6.1 fase A, §6.3)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."trash_purge_due"("p_max_batches" integer DEFAULT 20)
 RETURNS "jsonb"
 LANGUAGE "plpgsql"
 SECURITY DEFINER
 SET "search_path" TO 'public'
AS $$
declare
  v_id       uuid;
  v_res      jsonb;
  v_purged   integer := 0;
  v_skipped  integer := 0;
  v_failed   integer := 0;
  v_results  jsonb := '[]'::jsonb;
  v_err      text;
  v_attempts integer;
begin
  for v_id in
    select id from public.trash_batches
     where status = 'trashed' and purge_after <= now()
     order by purge_after
     limit greatest(coalesce(p_max_batches, 20), 0)
  loop
    -- Cada lote, su propia subtransacción (§6.3): si se cae a la mitad se
    -- revierte ENTERO —ni filas borradas ni entradas encoladas— y el bucle
    -- sigue con el siguiente. Los lotes anteriores ya quedaron confirmados.
    begin
      v_res := public._trash_purge_one(v_id, null);
      if coalesce((v_res->>'purged')::boolean, false) then
        v_purged := v_purged + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
      v_results := v_results || jsonb_build_array(v_res);
    exception when others then
      v_err := sqlerrm;
      v_failed := v_failed + 1;

      update public.trash_batches
         set purge_attempts = purge_attempts + 1, purge_error = v_err
       where id = v_id
      returning purge_attempts into v_attempts;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'batch_id', v_id, 'purged', false, 'reason', 'error',
        'error', v_err, 'attempts', v_attempts));

      -- Al tercer intento fallido, el dueño se entera (§6.3).
      if v_attempts = 3 then
        insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
        select p.id, 'general', 'La papelera no pudo purgar un lote',
               format('El lote %s falló %s veces: %s', v_id, v_attempts, v_err),
               'trash_batches', v_id
          from public.profiles p
         where p.role = 'owner' and p.is_active and not p.is_blocked;
      end if;
    end;
  end loop;

  return jsonb_build_object('purged', v_purged, 'skipped', v_skipped,
                            'failed', v_failed, 'batches', v_results);
end;
$$;

ALTER FUNCTION "public"."trash_purge_due"(integer) OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_purge_due"(integer) IS 'Fase A de la purga (docs/papelera-vehiculos.md §6.1): por cada lote vencido (status trashed, purge_after <= now()), en su propia subtransacción, encola storage y borra las filas. SÓLO conoce lotes — nunca selecciona por deleted_at < now() - 30 días, que barrería el legado de USA en la primera corrida. Un lote que falla suma purge_attempts, guarda purge_error y no frena a los demás; al tercer intento notifica al dueño. Correrla dos veces es no-op. Job de pg_cron `papelera-purgar`, CREADO INACTIVO. GRANT sólo a service_role, como web_purge_old_events.';

REVOKE ALL ON FUNCTION "public"."trash_purge_due"(integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_purge_due"(integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. trash_purge_batch — vaciar antes de tiempo, SÓLO el dueño (§10)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."trash_purge_batch"("p_batch_id" "uuid")
 RETURNS "jsonb"
 LANGUAGE "plpgsql"
 SECURITY DEFINER
 SET "search_path" TO 'public'
AS $$
declare
  v_status text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Ni admin ni asesor: §10. El admin manda a la papelera y restaura, pero no
  -- se saltea la retención — los 30 días existen para cubrir el error de quien
  -- más borra, y el que más borra es el admin.
  if public.get_my_role() is distinct from 'owner' then
    raise exception 'Vaciar la papelera antes de tiempo es sólo del dueño.';
  end if;

  select status into v_status from public.trash_batches where id = p_batch_id;
  if v_status is null then
    raise exception 'Lote no encontrado';
  end if;
  if v_status = 'purged' then
    raise exception 'Ese lote ya se purgó.';
  end if;
  if v_status = 'restored' then
    raise exception 'Ese lote se restauró: no queda nada para purgar.';
  end if;

  return public._trash_purge_one(p_batch_id, auth.uid());
end;
$$;

ALTER FUNCTION "public"."trash_purge_batch"("uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_purge_batch"("uuid") IS 'Purga un lote AHORA, sin esperar los 30 días (docs/papelera-vehiculos.md §10). Sólo el dueño: el admin puede mandar doscientos vehículos a la papelera y restaurarlos, pero no vaciarla — si el mismo rol pudiera saltearse la retención, la retención no protegería del caso para el que existe. Los invariantes del §6.4 se aplican igual y su mensaje llega tal cual al llamador (a diferencia del job, que lo guarda en purge_error). No toca storage: eso es la fase B.';

REVOKE ALL ON FUNCTION "public"."trash_purge_batch"("uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_purge_batch"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_purge_batch"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. trash_storage_gc_dispatch — el disparador de la fase B (§6.1)
-- -----------------------------------------------------------------------------
-- Mismo patrón que notify_web_content_revalidate (20260911163000): la URL y el
-- secreto salen de `vault`, así el horario queda versionado en una migración y
-- el destino no. Sin los dos secretos cargados NO HACE NADA — ni error, ni
-- request. Es la segunda cerradura de esta etapa: aunque alguien prendiera el
-- job por error, sin vault no se borra ni un objeto.

CREATE OR REPLACE FUNCTION "public"."trash_storage_gc_dispatch"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_url     text;
  v_secret  text;
  v_pending integer;
begin
  select count(*) into v_pending from public.storage_gc_queue;
  if v_pending = 0 then
    return;
  end if;

  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'trash_storage_gc_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'trash_storage_gc_secret';

  if v_url is null or v_secret is null then
    raise warning 'trash_storage_gc_dispatch: faltan los secretos de vault (trash_storage_gc_url / trash_storage_gc_secret). % objeto(s) esperando en storage_gc_queue.', v_pending;
    return;
  end if;

  perform net.http_post(
    v_url,
    '{}'::jsonb,
    '{}'::jsonb,
    jsonb_build_object('Content-type', 'application/json',
                       'Authorization', 'Bearer ' || v_secret),
    10000
  );
exception
  when others then
    raise warning 'trash_storage_gc_dispatch: %', sqlerrm;
end;
$$;

ALTER FUNCTION "public"."trash_storage_gc_dispatch"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_storage_gc_dispatch"() IS 'Dispara la edge function trash-storage-gc (fase B de la purga, docs/papelera-vehiculos.md §6.1) con net.http_post a <vault.trash_storage_gc_url>, autenticada con <vault.trash_storage_gc_secret>. No hace nada si la cola está vacía o si falta alguno de los dos secretos: el barrido de objetos no puede empezar por accidente. Nunca levanta: un fallo del webhook no puede abortar el job de cron. Job de pg_cron `papelera-storage-gc`, CREADO INACTIVO.';

REVOKE ALL ON FUNCTION "public"."trash_storage_gc_dispatch"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_storage_gc_dispatch"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. Los dos jobs de pg_cron — CREADOS INACTIVOS
-- -----------------------------------------------------------------------------
-- Nada se purga por el deploy. `cron.schedule` crea el job ACTIVO, así que se
-- lo apaga en la misma transacción — y sólo a los que esta migración crea: si
-- el dueño ya los prendió (paso 3 de la cabecera), re-aplicarla NO se los
-- vuelve a apagar. El bloque termina afirmando lo que prometió: los dos jobs
-- existen, y ninguno de los recién creados quedó activo.

DO $$
DECLARE
  v_creados text[] := '{}';
  v_activos text;
  v_total   integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'papelera-purgar') THEN
    PERFORM cron.schedule('papelera-purgar', '30 7 * * *',
                          $cmd$select public.trash_purge_due();$cmd$);
    v_creados := v_creados || 'papelera-purgar'::text;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'papelera-storage-gc') THEN
    PERFORM cron.schedule('papelera-storage-gc', '45 7 * * *',
                          $cmd$select public.trash_storage_gc_dispatch();$cmd$);
    v_creados := v_creados || 'papelera-storage-gc'::text;
  END IF;

  -- `cron.alter_job` y no `UPDATE cron.job`: la tabla es de `supabase_admin` y
  -- `postgres` sólo tiene SELECT sobre ella (la función es la puerta oficial).
  PERFORM cron.alter_job(jobid, active := false)
     FROM cron.job WHERE jobname = ANY (v_creados);

  SELECT string_agg(jobname, ', ' ORDER BY jobname) INTO v_activos
    FROM cron.job WHERE jobname = ANY (v_creados) AND active;
  IF v_activos IS NOT NULL THEN
    RAISE EXCEPTION 'Los jobs de la papelera se crean INACTIVOS y % quedó activo. Prenderlos es una decisión del dueño (ver la cabecera de 20260918160000), no un efecto del deploy.', v_activos;
  END IF;

  SELECT count(*) INTO v_total FROM cron.job
   WHERE jobname IN ('papelera-purgar', 'papelera-storage-gc');
  IF v_total <> 2 THEN
    RAISE EXCEPTION 'Faltan jobs de la papelera: se esperaban 2 y hay %.', v_total;
  END IF;
END
$$;
