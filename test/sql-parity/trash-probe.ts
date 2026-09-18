/**
 * Red 1 de la papelera (docs/papelera-vehiculos.md §1.6): una sonda de
 * COMPORTAMIENTO sobre el sitio público, no de texto.
 *
 * POR QUÉ COMPORTAMIENTO. Las vistas de `web` corren como su dueño, sin RLS:
 * si la vista no filtra la papelera, nada la filtra, y el peor caso del §1.1
 * es un vehículo borrado que la revalidación re-publica con caché fresco.
 * Verificar que el filtro "está escrito" miente de dos maneras:
 * `view_column_usage` dice que la vista LEE `deleted_at`, no que FILTRA por
 * ella (un `CASE` que la nombre pasa), y buscar `deleted_at IS NULL` en
 * `pg_get_viewdef()` es la lección del squash del 2026-09-07 con otra ropa.
 * Lo que importa es el resultado, así que se mide el resultado.
 *
 * QUÉ HACE. Dentro de un `BEGIN … ROLLBACK` sobre la base local:
 *   1. Siembra un fixture por origen (USA, China, Oficina y una cotización
 *      final anclada al USA) con TODO lo que habilita la vitrina prendido.
 *   2. Enumera las vistas de `web` desde `pg_class` —no desde un manifiesto:
 *      una vista nueva entra sola— y calcula, siguiendo `pg_depend` de forma
 *      transitiva, qué tablas de la papelera lee cada una.
 *   3. ANTES: mira cada vista como `anon` (el rol del sitio), llama a
 *      `web.solicitar_asesor` con cada vehículo, y lee las raíces como un
 *      admin autenticado.
 *   4. Manda USA/China/Oficina a la papelera con la RPC real
 *      (`trash_vehicles`, etapa 5), con el jwt de un admin del seed — la
 *      cotización final viaja sola, anclada al USA (§2.1). Después la vuelve
 *      a tocar sin `auth.uid()`, como la futura migración de adopción del
 *      legado (etapa 6), para el chequeo de triggers de §5.
 *   5. DESPUÉS: mira exactamente lo mismo. Es la pregunta del §1.1 tal cual:
 *      el sitio recibe la revalidación, vuelve a consultar, ¿qué le devuelve
 *      la vista?
 *
 * CONTROL POSITIVO. Una vista que lee la raíz de un origen tiene que mostrar
 * su fixture ANTES. Si no, el "después: ausente" no prueba nada (nunca estuvo
 * presente) y el test falla pidiendo ajustar el fixture — nunca sacando la
 * vista de la sonda. Un control positivo en falso deja pasar cualquier cosa.
 *
 * "Ver" un fixture = su id o su marcador (un texto único que el fixture lleva
 * en título/marca/modelo/URL de foto) aparece en el JSON de alguna fila de la
 * vista. No importa en qué columna ni cómo esté escrito el filtro: `WHERE`,
 * `JOIN` a otra vista, `NOT EXISTS`.
 *
 * DETERMINISTA: los ids y marcadores nacen y mueren en la transacción; al
 * snapshot sólo llegan booleanos, así que `snapshot-freshness` puede
 * regenerarlo y compararlo byte a byte.
 */
import {
  ALL_TRASH_TABLES,
  TRASH_ORIGINS,
  TRASH_TABLES,
  TRASH_TABLES_REGEX,
  type TrashOrigin,
  type TrashTable,
} from './manifest'

/** Los orígenes que son un vehículo publicable (la cotización no lo es). */
export const VEHICLE_ORIGINS = ['usa', 'china', 'oficina'] as const
export type VehicleOrigin = (typeof VEHICLE_ORIGINS)[number]

export interface TrashProbeCell {
  before: boolean
  after: boolean
}

export interface TrashProbeView {
  /** Tablas de la papelera que la vista lee, siguiendo `pg_depend` transitivo. */
  reads: TrashTable[]
  /** Por origen con fixture: ¿se ve antes / después de la papelera? */
  origins: Partial<Record<TrashOrigin, TrashProbeCell>>
}

export interface TrashProbeContact {
  /** El mensaje de WhatsApp nombra al vehículo. */
  labeled: boolean
  /** La fila de `web_contact_requests` quedó apuntando al vehículo. */
  linked: boolean
}

export interface TrashProbeSnapshot {
  /** Orígenes para los que la sonda sembró un fixture. */
  fixtures: TrashOrigin[]
  /** Todas las vistas de `web`, enumeradas de `pg_class`. */
  views: Record<string, TrashProbeView>
  solicitarAsesor: Record<
    VehicleOrigin,
    { before: TrashProbeContact; after: TrashProbeContact }
  >
  /** Leer la raíz como un admin autenticado (RLS con la `FOR ALL` de admin). */
  rls: Record<TrashOrigin, TrashProbeCell>
  /** §5, ejercitado: la cotización final se marca sin `auth.uid()`. */
  triggers: {
    finalQuoteTrashedWithoutUser: boolean
    quoteRevisionWritten: boolean
    quoteUpdatedAtTouched: boolean
    vehicleUpdatedLogged: boolean
  }
}

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function sqlTextArray(values: readonly string[]): string {
  return `array[${values.map(sqlLiteral).join(', ')}]::text[]`
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON de `_sonda_papelera`. Cualquier error aborta la
 * transacción y el generador falla — nunca queda nada escrito.
 */
export function trashProbeSql(): string {
  const tables = sqlTextArray(ALL_TRASH_TABLES)
  const tableOrigin = sqlLiteral(
    JSON.stringify(
      Object.fromEntries(
        TRASH_ORIGINS.flatMap((o) => TRASH_TABLES[o].map((t) => [t, o])),
      ),
    ),
  )
  return `
begin;

create temp table _sonda_papelera (payload jsonb) on commit drop;

do $sonda$
declare
  v_tables       constant text[] := ${tables};
  v_regex        constant text   := ${sqlLiteral(TRASH_TABLES_REGEX)};
  v_table_origin constant jsonb  := ${tableOrigin}::jsonb;
  v_tag          constant text   := substr(md5(clock_timestamp()::text || random()::text), 1, 12);
  v_owner    uuid;
  v_admin    uuid;
  v_state    uuid;
  v_category uuid;
  v_batch    uuid;
  v_id       uuid;
  v_ids      jsonb := '{}'::jsonb;  -- origen → id del fixture
  v_markers  jsonb := '{}'::jsonb;  -- origen → texto único en sus columnas visibles
  v_reads    jsonb;                 -- vista → tablas de la papelera que lee
  v_obs      jsonb := '{}'::jsonb;  -- fase → { views, solicitarAsesor, rls }
  v_phase    text;
  v_view     text;
  v_origin   text;
  v_seen     boolean;
  v_per_view jsonb;
  v_views    jsonb;
  v_asesor   jsonb;
  v_rls      jsonb;
  v_token    text;
  v_msg      text;
  v_req      public.web_contact_requests%rowtype;
  v_rev_before bigint;
  v_upd_before timestamptz;
  v_final_ok   boolean;
  v_triggers   jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  if v_owner is null or v_admin is null then
    raise exception 'La sonda de la papelera necesita un owner y un admin activos en la base local (supabase/seed).';
  end if;

  -- ── Qué tablas de la papelera lee cada vista de web ─────────────────────
  -- pg_depend de la regla _RETURN de cada vista, transitivo a través de otras
  -- vistas. Una función que devuelve filas (proretset) no deja dependencias
  -- de su cuerpo: se la cuenta como lectora de lo que su cuerpo nombre, del
  -- lado conservador (de más, el control positivo lo hace ruidoso).
  v_reads := (
    with recursive
      web_views as (
        select c.oid, c.relname
          from pg_class c
         where c.relnamespace = 'web'::regnamespace and c.relkind in ('v', 'm')
      ),
      edges as (
        select r.ev_class as src, d.refclassid, d.refobjid
          from pg_rewrite r
          join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid
         where d.refobjid <> r.ev_class
      ),
      reach(view_oid, refclassid, refobjid) as (
        select w.oid, e.refclassid, e.refobjid
          from web_views w join edges e on e.src = w.oid
        union
        select reach.view_oid, e.refclassid, e.refobjid
          from reach join edges e on e.src = reach.refobjid
         where reach.refclassid = 'pg_class'::regclass
      ),
      read_tables(view_oid, t) as (
        select r.view_oid, c.relname::text
          from reach r join pg_class c on c.oid = r.refobjid
         where r.refclassid = 'pg_class'::regclass
           and c.relnamespace = 'public'::regnamespace
           and c.relname = any (v_tables)
        union
        select r.view_oid, m[1]
          from reach r
          join pg_proc p on p.oid = r.refobjid
          cross join lateral regexp_matches(p.prosrc, v_regex, 'g') m
         where r.refclassid = 'pg_proc'::regclass and p.proretset
      )
    select coalesce(jsonb_object_agg(w.relname, coalesce(
             (select jsonb_agg(distinct rt.t order by rt.t) from read_tables rt where rt.view_oid = w.oid),
             '[]'::jsonb)), '{}'::jsonb)
      from web_views w
  );

  -- ── Fixtures: todo lo que habilita la vitrina, prendido ─────────────────
  update public.web_settings set show_usa = true, show_china = true, show_office = true where id = 1;
  if not found then
    raise exception 'La sonda necesita la fila web_settings id = 1.';
  end if;

  -- USA: una fase vitrina y activa (la inicial, marcada así dentro de la transacción).
  select id into v_state from public.vehicle_states order by is_initial desc, sort_order limit 1;
  update public.vehicle_states set is_public_listing = true, is_active = true where id = v_state;
  v_markers := v_markers || jsonb_build_object('usa', 'SondaPapeleraUsa' || v_tag);
  insert into public.vehicles
    (lot, name, brand, model, created_by, updated_by, current_state_id,
     is_public, public_highlight, public_price_usd, image_url)
  values
    ('SONDA' || v_tag, v_markers->>'usa', v_markers->>'usa', v_markers->>'usa', v_owner, v_owner, v_state,
     true, true, 12345, 'https://sonda.invalid/' || (v_markers->>'usa') || '.webp')
  returning id into v_id;
  v_ids := v_ids || jsonb_build_object('usa', v_id);

  -- China: categoría activa propia, con foto.
  insert into public.catalog_categories (name, created_by, is_active)
  values ('SondaPapeleraCategoria' || v_tag, v_owner, true)
  returning id into v_category;
  v_markers := v_markers || jsonb_build_object('china', 'SondaPapeleraChina' || v_tag);
  insert into public.catalog_vehicles
    (category_id, description, brand, model, created_by, is_public, is_active, public_highlight, public_price_usd)
  values
    (v_category, v_markers->>'china', v_markers->>'china', v_markers->>'china', v_owner, true, true, true, 12345)
  returning id into v_id;
  v_ids := v_ids || jsonb_build_object('china', v_id);
  insert into public.catalog_vehicle_images (catalog_vehicle_id, url, sort_order)
  values (v_id, 'https://sonda.invalid/' || (v_markers->>'china') || '.webp', 0);

  -- Oficina: disponible, con foto.
  v_markers := v_markers || jsonb_build_object('oficina', 'SondaPapeleraOficina' || v_tag);
  insert into public.office_vehicles
    (brand, title, model, created_by, is_public, is_active, status, public_highlight, price_usd)
  values
    (v_markers->>'oficina', v_markers->>'oficina', v_markers->>'oficina', v_owner, true, true, 'available', true, 12345)
  returning id into v_id;
  v_ids := v_ids || jsonb_build_object('oficina', v_id);
  insert into public.office_vehicle_images (office_vehicle_id, url, sort_order)
  values (v_id, 'https://sonda.invalid/' || (v_markers->>'oficina') || '.webp', 0);

  -- Cotización: una FINAL anclada al vehículo USA (viaja con él, §2.1). Su
  -- updated_at nace viejo a propósito: now() es fijo dentro de la
  -- transacción, y un trigger que lo pisara con now() no se notaría si ya
  -- valiera now().
  v_markers := v_markers || jsonb_build_object('cotizacion', 'SondaPapeleraCotizacion' || v_tag);
  insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title, created_at, updated_at)
  values (v_owner, 'usa', 'final', 'active', (v_ids->>'usa')::uuid, v_markers->>'cotizacion',
          now() - interval '90 days', now() - interval '90 days')
  returning id into v_id;
  v_ids := v_ids || jsonb_build_object('cotizacion', v_id);

  -- ── Antes y después ─────────────────────────────────────────────────────
  foreach v_phase in array array['before', 'after'] loop
    if v_phase = 'after' then
      -- Mandar a la papelera con la RPC REAL (etapa 5), con el jwt de un
      -- admin del seed — no un UPDATE directo: esto es lo que ejercita
      -- trash_vehicles de punta a punta (permisos, huella, corte de
      -- vínculos) y no sólo el resultado de marcar deleted_at. Un lote
      -- 'single' por origen: el USA de este fixture tiene una cotización
      -- final activa anclada (a propósito, para el chequeo de triggers de
      -- abajo), así que necesita confirm_warnings=true — 'bulk' la
      -- excluiría en silencio (§9) y el USA nunca se marcaría.
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
      set local role authenticated;
      perform public.trash_vehicles(
        jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_ids->>'usa')),
        'single', 'sonda de test/sql-parity/trash-probe.ts', true, null);
      perform public.trash_vehicles(
        jsonb_build_array(jsonb_build_object('origin', 'china', 'id', v_ids->>'china')),
        'single', 'sonda de test/sql-parity/trash-probe.ts', true, null);
      perform public.trash_vehicles(
        jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_ids->>'oficina')),
        'single', 'sonda de test/sql-parity/trash-probe.ts', true, null);
      reset role;
      perform set_config('request.jwt.claims', '', true);

      select trash_batch_id into v_batch from public.vehicles where id = (v_ids->>'usa')::uuid;

      -- La cotización final, YA marcada por la RPC de arriba (viajó con su
      -- USA): acá se vuelve a tocar SIN auth.uid(), como corre la futura
      -- migración de adopción del legado (etapa 6) — el gate de rol, la
      -- revisión y updated_at tienen que ignorar la papelera pase lo que
      -- pase con quién firma el cambio (§5).
      select count(*) into v_rev_before from public.quote_revisions
       where quote_id = (v_ids->>'cotizacion')::uuid;
      select updated_at into v_upd_before from public.quotes
       where id = (v_ids->>'cotizacion')::uuid;
      begin
        update public.quotes
           set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch
         where id = (v_ids->>'cotizacion')::uuid;
        v_final_ok := true;
      exception when others then
        v_final_ok := false;
      end;

      v_triggers := jsonb_build_object(
        'finalQuoteTrashedWithoutUser', v_final_ok,
        'quoteRevisionWritten',
          (select count(*) from public.quote_revisions
            where quote_id = (v_ids->>'cotizacion')::uuid) > v_rev_before,
        'quoteUpdatedAtTouched',
          (select updated_at from public.quotes
            where id = (v_ids->>'cotizacion')::uuid) is distinct from v_upd_before,
        'vehicleUpdatedLogged',
          exists (select 1 from public.audit_logs
                   where target_table = 'vehicles' and action = 'vehicle_updated'
                     and target_id = (v_ids->>'usa')::uuid));
    end if;

    -- Cada vista de web, como anon (el rol del sitio), por cada fixture.
    v_views := '{}'::jsonb;
    for v_view in
      select c.relname from pg_class c
       where c.relnamespace = 'web'::regnamespace and c.relkind in ('v', 'm')
       order by c.relname
    loop
      v_per_view := '{}'::jsonb;
      for v_origin in select k from jsonb_object_keys(v_ids) k order by k loop
        set local role anon;
        execute format(
          'select exists (select 1 from web.%I t where strpos(to_jsonb(t)::text, $1) > 0 or strpos(to_jsonb(t)::text, $2) > 0)',
          v_view)
          into v_seen
          using v_ids->>v_origin, v_markers->>v_origin;
        reset role;
        v_per_view := v_per_view || jsonb_build_object(v_origin, v_seen);
      end loop;
      v_views := v_views || jsonb_build_object(v_view, v_per_view);
    end loop;

    -- «Contactar asesor» desde la ficha de cada vehículo, como anon. Un
    -- token nuevo por llamada: sin reuso de solicitud abierta ni freno.
    v_asesor := '{}'::jsonb;
    foreach v_origin in array array['usa', 'china', 'oficina'] loop
      v_token := 'sondaPapelera' || v_tag || v_phase || v_origin;
      set local role anon;
      select s.mensaje into v_msg
        from web.solicitar_asesor(
               p_visitor_token => v_token,
               p_source        => 'ficha_vehiculo',
               p_origen        => v_origin,
               p_vehiculo_id   => (v_ids->>v_origin)::uuid) s;
      reset role;
      select * into v_req from public.web_contact_requests where visitor_token = v_token;
      v_asesor := v_asesor || jsonb_build_object(v_origin, jsonb_build_object(
        'labeled', strpos(coalesce(v_msg, ''), v_markers->>v_origin) > 0,
        'linked',  coalesce((v_ids->>v_origin)::uuid in
                     (v_req.vehicle_id, v_req.catalog_vehicle_id, v_req.office_vehicle_id), false)));
    end loop;

    -- Las raíces leídas por un admin autenticado: China y Oficina tienen una
    -- política FOR ALL de admin que se suma con OR a la de lectura.
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v_rls := jsonb_build_object(
      'usa',        exists (select 1 from public.vehicles         where id = (v_ids->>'usa')::uuid),
      'china',      exists (select 1 from public.catalog_vehicles where id = (v_ids->>'china')::uuid),
      'oficina',    exists (select 1 from public.office_vehicles  where id = (v_ids->>'oficina')::uuid),
      'cotizacion', exists (select 1 from public.quotes           where id = (v_ids->>'cotizacion')::uuid));
    reset role;
    perform set_config('request.jwt.claims', '', true);

    v_obs := v_obs || jsonb_build_object(v_phase, jsonb_build_object(
      'views', v_views, 'solicitarAsesor', v_asesor, 'rls', v_rls));
  end loop;

  insert into _sonda_papelera (payload)
  values (jsonb_build_object(
    'fixtures', (select jsonb_agg(k order by k) from jsonb_object_keys(v_ids) k),
    'reads',    v_reads,
    'before',   v_obs->'before',
    'after',    v_obs->'after',
    'triggers', v_triggers));
end
$sonda$;

select payload::text from _sonda_papelera;

rollback;
`
}

interface RawPhase {
  views: Record<string, Partial<Record<TrashOrigin, boolean>>>
  solicitarAsesor: Record<VehicleOrigin, TrashProbeContact>
  rls: Record<TrashOrigin, boolean>
}

interface RawProbe {
  fixtures: TrashOrigin[]
  reads: Record<string, TrashTable[]>
  before: RawPhase
  after: RawPhase
  triggers: TrashProbeSnapshot['triggers']
}

function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const key of Object.keys(obj).sort()) {
    out[key] = obj[key] as T
  }
  return out
}

/** De la salida cruda del script a la forma del snapshot. */
export function parseTrashProbe(output: string): TrashProbeSnapshot {
  const raw = JSON.parse(output) as RawProbe

  const views: Record<string, TrashProbeView> = {}
  for (const [view, reads] of Object.entries(raw.reads)) {
    const origins: Partial<Record<TrashOrigin, TrashProbeCell>> = {}
    for (const origin of raw.fixtures) {
      origins[origin] = {
        before: raw.before.views[view]?.[origin] ?? false,
        after: raw.after.views[view]?.[origin] ?? false,
      }
    }
    views[view] = { reads, origins }
  }

  const solicitarAsesor = Object.fromEntries(
    VEHICLE_ORIGINS.map((o) => [
      o,
      {
        before: raw.before.solicitarAsesor[o],
        after: raw.after.solicitarAsesor[o],
      },
    ]),
  ) as TrashProbeSnapshot['solicitarAsesor']

  const rls = Object.fromEntries(
    TRASH_ORIGINS.map((o) => [
      o,
      { before: raw.before.rls[o], after: raw.after.rls[o] },
    ]),
  ) as TrashProbeSnapshot['rls']

  return {
    fixtures: [...raw.fixtures].sort(),
    views: sortKeys(views),
    solicitarAsesor,
    rls,
    triggers: raw.triggers,
  }
}
