import {
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from '../../src/features/cotizaciones/dealer/lib/dealer-pair-columns'

/**
 * La pareja 20/40 pies de la Compra dealer USA (docs/dealer-pareja.md §1, §1.2,
 * §3.3 y §8; parte P1), medida por COMPORTAMIENTO. El texto de las funciones lo
 * fija `dealer-pair.sql-parity.test.ts`; esto prueba lo que hacen.
 *
 * Todo corre en `BEGIN … ROLLBACK` con `SET CONSTRAINTS ALL IMMEDIATE`: sin eso
 * un trigger diferido no corre antes del ROLLBACK y nada fallaría nunca (el
 * mismo truco que `part-flow-config-probe.ts`). El caso `deferred/*` prueba
 * aparte que los chequeos SON diferidos: dos sentencias que juntas dejan la
 * pareja entera pasan, una fila sola cae al volver a inmediato.
 *
 * Lo que mide, por bloque:
 *   - `insert/*`: el alta en bloque pasa; una sola, dos de 20, una compartida
 *     distinta, el destino distinto o la pareja en un origen que no es dealer
 *     fallan.
 *   - `update/*`: una compartida en una sola fila falla; cambiar de pareja
 *     también (el contenedor lo frena el índice único); una por contenedor y
 *     un contador pasan.
 *   - `delete/*`, `deleteQuote/*`: borrar una sola cae; `delete_quote` borra
 *     las dos, y los frenos de comprobantes y chat nombran el contenedor.
 *   - `status/*`: `set_quote_status` cambia las dos.
 *   - `rpc/*`: `update_dealer_quote_pair` — PT409 con el token viejo, 42501 a
 *     quien no es el autor, 22023 con un cuerpo mal formado, y el guardado
 *     deja las dos filas iguales en lo compartido y distintas por contenedor.
 *   - `favorite/*`, `report/*`: favorito y reporte NO mueven `updated_at`.
 *   - `suelta/*`: una dealer suelta se comporta como siempre.
 *   - `origins`: una cotización USA, una China y una Oficina (con una hermana
 *     de control) — `delete_quote`, `set_quote_status`, favorito y reporte
 *     afectan sólo su fila, con los mismos contadores y estados de siempre;
 *     lo único distinto es que favorito y reporte no mueven `updated_at`.
 *
 * Sólo SQLSTATE, mensajes, conteos y booleanos: nada de uuids ni fechas, porque
 * `snapshot-freshness.test.ts` regenera todo y compara byte a byte.
 */

export interface DealerPairOutcome {
  sqlstate: string | null
  message: string | null
  detail: string | null
}

/** Una fila de una pareja (o de una suelta), sin identificadores. */
export interface DealerPairRowState {
  container: number
  status: string
  title: string | null
  auction: number
  transport: number
  hybridExport: number
  totalUsd: number | null
  totalBob: number | null
  totalUsdBlue: number | null
  destination: string | null
  favorites: number
  reports: number
  views: number
  /** `updated_at` ya no es el centinela con el que se sembró la fila. */
  updatedAtMoved: boolean
}

export interface DealerPairOriginFacts {
  afterFavorite: {
    favorites: number
    status: string
    updatedAtMoved: boolean
    controlFavorites: number
  }
  afterReport: {
    reports: number
    reportedBy: boolean
    status: string
    updatedAtMoved: boolean
    controlReports: number
  }
  afterInvalid: { target: string; control: string; updatedAtMoved: boolean }
  afterDelete: { targetGone: boolean; controlStays: boolean }
}

export interface DealerPairProbeSnapshot {
  cases: Record<string, DealerPairOutcome>
  /** Estado de una pareja (o suelta) en un momento dado, ordenado por contenedor. */
  pairs: Record<string, DealerPairRowState[]>
  /** `updated_at` distintos entre las dos filas de la pareja, tras el guardado. */
  distinctUpdatedAt: Record<string, number>
  rpcResult: {
    keys: string[]
    idKeys: string[]
    idsAreTheRows: boolean
    updatedAtIsTheRows: boolean
  }
  origins: Record<'usa' | 'china' | 'office', DealerPairOriginFacts>
  catalog: {
    /** `pg_get_triggerdef(oid, true)` de los tres CONSTRAINT TRIGGER. */
    triggers: Record<string, string>
    triggerFlags: Record<
      string,
      { deferrable: boolean; initiallyDeferred: boolean; internal: boolean }
    >
    /** `pg_indexes.indexdef` del índice único de la pareja. */
    uniqueIndex: string | null
    /** `pg_indexes.indexdef` del índice del orden de `/cotizaciones` (P2, 20261104130000). */
    listOrderIndex: string | null
    /**
     * ¿Puede `authenticated` / `anon` ejecutar la función de trigger? (P2: `authenticated`
     * ya no; el chequeo diferido corre igual, y lo prueban los casos de arriba, que escriben
     * como `authenticated`.)
     */
    checkFnExecute: { authenticated: boolean; anon: boolean }
  }
}

const textArray = (list: readonly string[]): string =>
  `array[${list.map((c) => `'${c}'`).join(', ')}]::text[]`

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function dealerPairProbeSql(): string {
  const written = textArray(DEALER_PAIR_WRITTEN_SHARED_COLUMNS)
  const perContainer = DEALER_PAIR_PER_CONTAINER_COLUMNS
  return `
begin;

create temp table _sonda_dp (payload jsonb) on commit drop;
create temp table _dp_r (n serial, kind text, key text, val jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). p_keep = false: mide y deshace (RB000);
-- p_keep = true: los efectos quedan. Devuelve {sqlstate, message, detail}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean) returns jsonb
language plpgsql as $f$
declare
  v_state  text;
  v_msg    text;
  v_detail text;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      get stacked diagnostics v_detail = pg_exception_detail;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'detail', v_detail);
end
$f$;

-- Lo mismo, pero una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda de la pareja dealer falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Corre p_sql como anon (el rol del sitio público).
create function pg_temp.as_anon(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
begin
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'detail', null);
end
$f$;

-- Una sentencia como postgres (sin RLS: quotes no tiene política DELETE), midiendo y deshaciendo.
create function pg_temp.as_postgres(p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state  text;
  v_msg    text;
  v_detail text;
begin
  begin
    execute p_sql;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      get stacked diagnostics v_detail = pg_exception_detail;
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'detail', v_detail);
end
$f$;

-- Corre p_sql como p_uid, se queda con el único valor jsonb que devuelve y deja los efectos.
create function pg_temp.as_user_json(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_out jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v_out;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_out;
end
$f$;

create function pg_temp.rec(p_kind text, p_key text, p_val jsonb) returns void
language sql as $f$
  insert into _dp_r (kind, key, val) values (p_kind, p_key, p_val)
$f$;

-- El INSERT de UNA fila dealer. updated_at sale con un centinela para poder ver si se mueve.
create function pg_temp.ins1(p_pair uuid, p_container int, p_author uuid, p_title text default 'sonda pareja') returns text
language sql as $f$
  select format('insert into public.quotes (created_by, import_source, kind, dealer_container, dealer_pair_id, title, created_at, updated_at) values (%L, ''dealer'', ''preliminary'', %s, %s, %L, ''2000-01-01T00:00:00Z'', ''2000-01-01T00:00:00Z'')',
                p_author, p_container, coalesce(quote_literal(p_pair), 'null'), p_title)
$f$;

-- El INSERT en BLOQUE de la pareja: una sola sentencia con las dos filas.
create function pg_temp.ins2(p_pair uuid, p_author uuid, p_auction40 numeric default 1000,
                             p_dest20 text default null, p_dest40 text default null) returns text
language sql as $f$
  select format('insert into public.quotes (created_by, import_source, kind, dealer_container, dealer_pair_id, title, created_at, updated_at, auction, dealer_destination) values (%L, ''dealer'', ''preliminary'', 20, %L, ''sonda pareja'', ''2000-01-01T00:00:00Z'', ''2000-01-01T00:00:00Z'', 1000, %L), (%L, ''dealer'', ''preliminary'', 40, %L, ''sonda pareja'', ''2000-01-01T00:00:00Z'', ''2000-01-01T00:00:00Z'', %s, %L)',
                p_author, p_pair, p_dest20, p_author, p_pair, p_auction40, p_dest40)
$f$;

create function pg_temp.pid(p_pair uuid, p_container int) returns uuid
language sql as $f$
  select id from public.quotes where dealer_pair_id = p_pair and dealer_container = p_container
$f$;

-- El estado de una pareja (o de una suelta, por id), ordenado por contenedor, sin identificadores.
create function pg_temp.state_of(p_where text) returns jsonb
language plpgsql as $f$
declare
  v_out jsonb;
begin
  execute format($q$
    select coalesce(jsonb_agg(jsonb_build_object(
             'container', dealer_container, 'status', status, 'title', title, 'auction', auction,
             'transport', transport, 'hybridExport', hybrid_export_cost, 'totalUsd', computed_total_usd,
             'totalBob', computed_total_bob, 'totalUsdBlue', computed_total_usd_blue,
             'destination', dealer_destination, 'favorites', favorites_count, 'reports', reports_count,
             'views', view_count, 'updatedAtMoved', updated_at <> '2000-01-01T00:00:00Z') order by dealer_container, title), '[]'::jsonb)
      from public.quotes where %s $q$, p_where) into v_out;
  return v_out;
end
$f$;

-- El cuerpo p_shared de la RPC: las columnas compartidas de una fila, con cambios encima.
create function pg_temp.shared_payload(p_id uuid, p_over jsonb) returns jsonb
language sql as $f$
  select coalesce(jsonb_object_agg(k, to_jsonb(q) -> k), '{}'::jsonb) || p_over
    from public.quotes q, unnest(${written}) as k
   where q.id = p_id
$f$;

create function pg_temp.per_payload(p_with_20 boolean) returns jsonb
language sql as $f$
  select case when p_with_20 then jsonb_build_object('20', jsonb_build_object(
           ${perContainer.map((c, i) => `'${c}', ${[9600, 1200, 100000, 1234000, 100100][i]}`).join(', ')}),
         '40', jsonb_build_object(
           ${perContainer.map((c, i) => `'${c}', ${[5800, 600, 60000, 734000, 60100][i]}`).join(', ')}))
         else jsonb_build_object('40', jsonb_build_object(
           ${perContainer.map((c, i) => `'${c}', ${[5800, 600, 60000, 734000, 60100][i]}`).join(', ')}))
         end
$f$;

create function pg_temp.rpc_sql(p_pair uuid, p_token text, p_shared jsonb, p_per jsonb) returns text
language sql as $f$
  select format('select public.update_dealer_quote_pair(%L, %L, %L::jsonb, %L::jsonb)', p_pair, p_token, p_shared, p_per)
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_a      uuid;
  v_b      uuid;
  v_p1     constant uuid := gen_random_uuid();
  v_p2     constant uuid := gen_random_uuid();
  v_p3     constant uuid := gen_random_uuid();
  v_p4     constant uuid := gen_random_uuid();
  v_p5     constant uuid := gen_random_uuid();
  v_p6     constant uuid := gen_random_uuid();
  v_pd     constant uuid := gen_random_uuid();
  v_s1     uuid;
  v_s2     uuid;
  v_conv   uuid;
  v_token  text;
  v_shared jsonb;
  v_res    jsonb;
  v_src    text;
  v_t      uuid;
  v_c      uuid;
  v_origins jsonb := '{}'::jsonb;
  v_f      jsonb;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_admin from public.profiles where role = 'admin' and is_active and not is_blocked order by id limit 1;
  select id into v_a from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_b from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_a order by id limit 1;
  if v_owner is null or v_admin is null or v_a is null or v_b is null then
    raise exception 'La sonda de la pareja dealer necesita un owner, un admin y dos asesores activos en el seed';
  end if;

  -- Sin esto los triggers diferidos no correrían antes del ROLLBACK. El caso deferred/* lo vuelve a diferir.
  set constraints all immediate;

  -- ── Alta ──────────────────────────────────────────────────────────────────
  perform pg_temp.rec('cases', 'insert/block', pg_temp.as_user(v_a, pg_temp.ins2(v_p1, v_a), true));
  perform pg_temp.rec('pairs', 'p1/afterInsert', pg_temp.state_of(format('dealer_pair_id = %L', v_p1)));
  perform pg_temp.rec('cases', 'insert/single', pg_temp.as_user(v_a, pg_temp.ins1(gen_random_uuid(), 20, v_a), false));
  perform pg_temp.rec('cases', 'insert/twoOf20', pg_temp.as_user(v_a, pg_temp.ins1(v_p1, 20, v_a), false));
  perform pg_temp.rec('cases', 'insert/thirdOf40', pg_temp.as_user(v_a, pg_temp.ins1(v_p1, 40, v_a), false));
  perform pg_temp.rec('cases', 'insert/sharedDiffers', pg_temp.as_user(v_a, pg_temp.ins2(gen_random_uuid(), v_a, 2000), false));
  perform pg_temp.rec('cases', 'insert/destinationEqual', pg_temp.as_user(v_a, pg_temp.ins2(gen_random_uuid(), v_a, 1000, 'Miami', 'Miami'), false));
  perform pg_temp.rec('cases', 'insert/destinationDiffers', pg_temp.as_user(v_a, pg_temp.ins2(gen_random_uuid(), v_a, 1000, 'Miami', 'Orlando'), false));
  perform pg_temp.rec('cases', 'insert/pairOnNonDealer', pg_temp.as_user(v_a, format(
    'insert into public.quotes (created_by, import_source, dealer_pair_id) values (%L, ''usa'', %L)', v_a, gen_random_uuid()), false));
  perform pg_temp.rec('cases', 'insert/destinationOnNonDealer', pg_temp.as_user(v_a, format(
    'insert into public.quotes (created_by, import_source, dealer_destination) values (%L, ''china'', ''Miami'')', v_a), false));
  perform pg_temp.rec('cases', 'insert/forAnotherAuthor', pg_temp.as_user(v_a, pg_temp.ins2(gen_random_uuid(), v_b), false));

  -- ── Los chequeos son DIFERIDOS: dos sentencias que juntas dejan la pareja entera pasan ──
  perform pg_temp.rec('cases', 'deferred/twoStatements', pg_temp.as_user(v_a,
    'set constraints all deferred; ' || pg_temp.ins1(v_pd, 20, v_a) || '; ' || pg_temp.ins1(v_pd, 40, v_a) || '; set constraints all immediate', false));
  perform pg_temp.rec('cases', 'deferred/loneRow', pg_temp.as_user(v_a,
    'set constraints all deferred; ' || pg_temp.ins1(v_pd, 20, v_a) || '; set constraints all immediate', false));

  -- ── UPDATE ────────────────────────────────────────────────────────────────
  perform pg_temp.rec('cases', 'update/sharedOneRow', pg_temp.as_user(v_a, format(
    'update public.quotes set title = ''otro'' where id = %L', pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/sharedBothRows', pg_temp.as_user(v_a, format(
    'update public.quotes set title = ''otro'' where dealer_pair_id = %L', v_p1), false));
  perform pg_temp.rec('cases', 'update/statusOneRow', pg_temp.as_user(v_a, format(
    'update public.quotes set status = ''invalid'' where id = %L', pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/destinationOneRow', pg_temp.as_user(v_a, format(
    'update public.quotes set dealer_destination = ''Miami'' where id = %L', pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/perContainerOneRow', pg_temp.as_user(v_a, format(
    'update public.quotes set transport = 9600 where id = %L', pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/pairChange', pg_temp.as_user(v_a, format(
    'update public.quotes set dealer_pair_id = %L where id = %L', gen_random_uuid(), pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/pairToNull', pg_temp.as_user(v_a, format(
    'update public.quotes set dealer_pair_id = null where id = %L', pg_temp.pid(v_p1, 20)), false));
  -- El 20 no se vuelve 40: lo frena el índice único (el trigger lo repite por si un día no estuviera).
  perform pg_temp.rec('cases', 'update/containerChange', pg_temp.as_user(v_a, format(
    'update public.quotes set dealer_container = 40 where id = %L', pg_temp.pid(v_p1, 20)), false));
  perform pg_temp.rec('cases', 'update/viewCount', pg_temp.as_user(v_a, format(
    'update public.quotes set view_count = view_count + 1, last_viewed_at = now() where id = %L', pg_temp.pid(v_p1, 20)), true));
  perform pg_temp.rec('pairs', 'p1/afterViewCount', pg_temp.state_of(format('dealer_pair_id = %L', v_p1)));

  -- ── DELETE directo (postgres: quotes no tiene política DELETE) ───────────────
  perform pg_temp.rec('cases', 'delete/oneRow', pg_temp.as_postgres(format(
    'delete from public.quotes where id = %L', pg_temp.pid(v_p1, 40))));
  perform pg_temp.rec('cases', 'delete/bothRows', pg_temp.as_postgres(format(
    'delete from public.quotes where dealer_pair_id = %L', v_p1)));

  -- ── delete_quote ─────────────────────────────────────────────────────────
  perform pg_temp.must(v_a, pg_temp.ins2(v_p2, v_a));
  perform pg_temp.rec('cases', 'deleteQuote/otherAdvisor', pg_temp.as_user(v_b, format(
    'select public.delete_quote(%L)', pg_temp.pid(v_p2, 40)), false));
  perform pg_temp.rec('cases', 'deleteQuote/pair', pg_temp.as_user(v_a, format(
    'select public.delete_quote(%L)', pg_temp.pid(v_p2, 40)), true));
  perform pg_temp.rec('pairs', 'p2/afterDeleteQuote', pg_temp.state_of(format('dealer_pair_id = %L', v_p2)));
  perform pg_temp.rec('cases', 'deleteQuote/again', pg_temp.as_user(v_a, format(
    'select public.delete_quote(%L)', gen_random_uuid()), false));

  -- Los dos frenos de siempre, ahora sobre las dos filas y nombrando el contenedor que frena.
  perform pg_temp.must(v_a, pg_temp.ins2(v_p5, v_a));
  insert into public.chat_conversations (kind, name, created_by) values ('group', 'sonda pareja dealer', v_owner) returning id into v_conv;
  insert into public.chat_messages (conversation_id, sender_id, kind, quote_id) values (v_conv, v_owner, 'quote', pg_temp.pid(v_p5, 40));
  perform pg_temp.rec('cases', 'deleteQuote/chatBlocks40', pg_temp.as_user(v_a, format(
    'select public.delete_quote(%L)', pg_temp.pid(v_p5, 20)), false));
  insert into public.quote_invoices (quote_id, number, customer_name, amount_usd) values (pg_temp.pid(v_p5, 20), 1, 'Cliente de la sonda', 100);
  perform pg_temp.rec('cases', 'deleteQuote/invoiceBlocks20', pg_temp.as_user(v_a, format(
    'select public.delete_quote(%L)', pg_temp.pid(v_p5, 40)), false));
  perform pg_temp.rec('pairs', 'p5/afterBlocked', pg_temp.state_of(format('dealer_pair_id = %L', v_p5)));

  -- ── set_quote_status ─────────────────────────────────────────────────────
  perform pg_temp.must(v_a, pg_temp.ins2(v_p3, v_a));
  perform pg_temp.rec('cases', 'status/asAdvisor', pg_temp.as_user(v_a, format(
    'select public.set_quote_status(%L, ''invalid'')', pg_temp.pid(v_p3, 20)), false));
  perform pg_temp.rec('cases', 'status/invalidate', pg_temp.as_user(v_owner, format(
    'select public.set_quote_status(%L, ''invalid'')', pg_temp.pid(v_p3, 20)), true));
  perform pg_temp.rec('pairs', 'p3/afterInvalid', pg_temp.state_of(format('dealer_pair_id = %L', v_p3)));
  perform pg_temp.rec('cases', 'status/reactivate', pg_temp.as_user(v_owner, format(
    'select public.set_quote_status(%L, ''active'')', pg_temp.pid(v_p3, 40)), true));
  perform pg_temp.rec('pairs', 'p3/afterReactivate', pg_temp.state_of(format('dealer_pair_id = %L', v_p3)));
  perform pg_temp.rec('cases', 'status/badStatus', pg_temp.as_user(v_owner, format(
    'select public.set_quote_status(%L, ''cualquiera'')', pg_temp.pid(v_p3, 40)), false));
  perform pg_temp.rec('cases', 'status/notFound', pg_temp.as_user(v_owner, format(
    'select public.set_quote_status(%L, ''invalid'')', gen_random_uuid()), false));

  -- ── Favorito y reporte: por fila, y sin mover updated_at ───────────────────────
  perform pg_temp.must(v_a, pg_temp.ins2(v_p6, v_a));
  perform pg_temp.rec('cases', 'favorite/pair', pg_temp.as_user(v_b, format(
    'select public.toggle_quote_favorite(%L)', pg_temp.pid(v_p6, 20)), true));
  perform pg_temp.rec('pairs', 'p6/afterFavorite', pg_temp.state_of(format('dealer_pair_id = %L', v_p6)));
  perform pg_temp.rec('cases', 'report/pair', pg_temp.as_user(v_b, format(
    'select public.report_quote(%L, ''motivo de la sonda'')', pg_temp.pid(v_p6, 40)), true));
  perform pg_temp.rec('pairs', 'p6/afterReport', pg_temp.state_of(format('dealer_pair_id = %L', v_p6)));

  -- ── update_dealer_quote_pair ────────────────────────────────────────────
  perform pg_temp.must(v_a, pg_temp.ins2(v_p4, v_a));
  select max(updated_at)::text into v_token from public.quotes where dealer_pair_id = v_p4;
  v_shared := pg_temp.shared_payload(pg_temp.pid(v_p4, 20),
    '{"title": "nuevo título", "auction": 70000, "dealer_destination": "Miami"}'::jsonb);
  perform pg_temp.rec('cases', 'rpc/stale', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, '1999-12-31T00:00:00Z', v_shared, pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/notAuthor', pg_temp.as_user(v_b,
    pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/admin', pg_temp.as_user(v_admin,
    pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/anon', pg_temp.as_anon(
    pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(true))));
  perform pg_temp.rec('cases', 'rpc/missingSharedKey', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, v_token, v_shared - 'auction', pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/extraSharedKey', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, v_token, v_shared || '{"dealer_container": 40}'::jsonb, pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/missingContainer', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(false)), false));
  perform pg_temp.rec('cases', 'rpc/notFound', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(gen_random_uuid(), v_token, v_shared, pg_temp.per_payload(true)), false));
  -- El bueno: deja las dos filas guardadas y devuelve los ids y el updated_at nuevo.
  v_res := pg_temp.as_user_json(v_a, pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(true)));
  perform pg_temp.rec('pairs', 'p4/afterRpc', pg_temp.state_of(format('dealer_pair_id = %L', v_p4)));
  -- Reintentar con el token VIEJO es un conflicto; con el nuevo, pasa.
  perform pg_temp.rec('cases', 'rpc/replayWithOldToken', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, v_token, v_shared, pg_temp.per_payload(true)), false));
  perform pg_temp.rec('cases', 'rpc/withReturnedToken', pg_temp.as_user(v_a,
    pg_temp.rpc_sql(v_p4, v_res ->> 'updated_at', v_shared, pg_temp.per_payload(true)), false));

  -- ── Una dealer suelta no cambia en nada ──────────────────────────────────
  perform pg_temp.rec('cases', 'suelta/insert', pg_temp.as_user(v_a, pg_temp.ins1(null, 20, v_a, 'suelta objetivo'), true));
  perform pg_temp.must(v_a, pg_temp.ins1(null, 20, v_a, 'suelta control'));
  select id into v_s1 from public.quotes where title = 'suelta objetivo';
  select id into v_s2 from public.quotes where title = 'suelta control';
  perform pg_temp.rec('cases', 'suelta/updateTitle', pg_temp.as_user(v_a, format(
    'update public.quotes set title = ''otro'' where id = %L', v_s1), false));
  perform pg_temp.rec('cases', 'suelta/updateContainer', pg_temp.as_user(v_a, format(
    'update public.quotes set dealer_container = 40 where id = %L', v_s1), false));
  perform pg_temp.rec('cases', 'suelta/status', pg_temp.as_user(v_owner, format(
    'select public.set_quote_status(%L, ''invalid'')', v_s1), true));
  perform pg_temp.rec('pairs', 'suelta/afterStatus', pg_temp.state_of(format('id in (%L, %L)', v_s1, v_s2)));
  perform pg_temp.rec('cases', 'suelta/delete', pg_temp.as_user(v_a, format(
    'select public.delete_quote(%L)', v_s1), true));
  perform pg_temp.rec('pairs', 'suelta/afterDelete', pg_temp.state_of(format('id in (%L, %L)', v_s1, v_s2)));

  -- ── USA, China y Oficina: igual que antes de la migración ────────────────────
  foreach v_src in array array['usa', 'china', 'office'] loop
    insert into public.quotes (created_by, import_source, title, created_at, updated_at)
      values (v_a, v_src, 'origen objetivo', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z') returning id into v_t;
    insert into public.quotes (created_by, import_source, title, created_at, updated_at)
      values (v_a, v_src, 'origen control', '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z') returning id into v_c;
    v_f := '{}'::jsonb;

    perform pg_temp.must(v_b, format('select public.toggle_quote_favorite(%L)', v_t));
    v_f := v_f || jsonb_build_object('afterFavorite', (
      select jsonb_build_object('favorites', t.favorites_count, 'status', t.status,
               'updatedAtMoved', t.updated_at <> '2000-01-01T00:00:00Z', 'controlFavorites', c.favorites_count)
        from public.quotes t, public.quotes c where t.id = v_t and c.id = v_c));

    perform pg_temp.must(v_b, format('select public.report_quote(%L, ''motivo de la sonda'')', v_t));
    v_f := v_f || jsonb_build_object('afterReport', (
      select jsonb_build_object('reports', t.reports_count, 'reportedBy', t.reported_by is not null, 'status', t.status,
               'updatedAtMoved', t.updated_at <> '2000-01-01T00:00:00Z', 'controlReports', c.reports_count)
        from public.quotes t, public.quotes c where t.id = v_t and c.id = v_c));

    perform pg_temp.must(v_owner, format('select public.set_quote_status(%L, ''invalid'')', v_t));
    v_f := v_f || jsonb_build_object('afterInvalid', (
      select jsonb_build_object('target', t.status, 'control', c.status,
               'updatedAtMoved', t.updated_at <> '2000-01-01T00:00:00Z')
        from public.quotes t, public.quotes c where t.id = v_t and c.id = v_c));

    perform pg_temp.must(v_a, format('select public.delete_quote(%L)', v_t));
    v_f := v_f || jsonb_build_object('afterDelete', jsonb_build_object(
      'targetGone', not exists (select 1 from public.quotes where id = v_t),
      'controlStays', exists (select 1 from public.quotes where id = v_c)));

    v_origins := v_origins || jsonb_build_object(v_src, v_f);
  end loop;

  insert into _sonda_dp (payload) values (jsonb_build_object(
    'cases', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dp_r where kind = 'cases'),
    'pairs', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _dp_r where kind = 'pairs'),
    'distinctUpdatedAt', jsonb_build_object(
      'p4', (select count(distinct updated_at) from public.quotes where dealer_pair_id = v_p4),
      'p3', (select count(distinct updated_at) from public.quotes where dealer_pair_id = v_p3)),
    'rpcResult', jsonb_build_object(
      'keys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_res) k),
      'idKeys', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_res -> 'ids') k),
      'idsAreTheRows', (v_res #>> '{ids,20}') = pg_temp.pid(v_p4, 20)::text and (v_res #>> '{ids,40}') = pg_temp.pid(v_p4, 40)::text,
      'updatedAtIsTheRows', (v_res ->> 'updated_at')::timestamptz = (select max(updated_at) from public.quotes where dealer_pair_id = v_p4)),
    'origins', v_origins,
    'catalog', jsonb_build_object(
      'triggers', (select coalesce(jsonb_object_agg(t.tgname, pg_get_triggerdef(t.oid, true)), '{}'::jsonb)
                     from pg_trigger t where t.tgrelid = 'public.quotes'::regclass and t.tgname like 'trg_quotes_dealer_pair_%'),
      'triggerFlags', (select coalesce(jsonb_object_agg(t.tgname, jsonb_build_object(
                         'deferrable', t.tgdeferrable, 'initiallyDeferred', t.tginitdeferred, 'internal', t.tgisinternal)), '{}'::jsonb)
                         from pg_trigger t where t.tgrelid = 'public.quotes'::regclass and t.tgname like 'trg_quotes_dealer_pair_%'),
      'uniqueIndex', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'quotes_dealer_pair_container_key'),
      'listOrderIndex', (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'quotes_list_order_idx'),
      'checkFnExecute', jsonb_build_object(
        'authenticated', has_function_privilege('authenticated', 'public.quotes_check_dealer_pair()', 'execute'),
        'anon', has_function_privilege('anon', 'public.quotes_check_dealer_pair()', 'execute')))));
end
$sonda$;

select payload::text from _sonda_dp;

rollback;
`
}

export function parseDealerPairProbe(raw: string): DealerPairProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la pareja dealer no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as DealerPairProbeSnapshot
}
