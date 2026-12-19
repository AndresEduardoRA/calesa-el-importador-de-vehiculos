/**
 * Un usuario BLOQUEADO (`profiles.is_blocked`) no escribe ni lee por la API de PostgREST ni por Storage (docs/DECISIONES.md,
 * 2026-11-05, «el bloqueo en toda la API»; migración `20261105140000_bloqueo_api.sql`), medido por COMPORTAMIENTO con cada
 * actor real del seed. Es la hermana mayor de `catalog-blocked-probe.ts` y de `dealer-catalog-probe.ts`: ésas miden 8 tablas;
 * ésta recorre TODAS las de `public`, los nueve buckets y las diez RPC `SECURITY DEFINER` que escribían sin mirar el bloqueo.
 *
 * Qué mide (todo en `BEGIN … ROLLBACK`, cada celda en su propia subtransacción que se deshace):
 *   - `rls/<actor>/<tabla>`: `leer|insertar|editar|borrar`. Leer, editar y borrar dan `rows` (tocó filas) o `none`; insertar
 *     da `allow` (la RLS lo dejó pasar: un 23xxx cuenta, porque el WITH CHECK se evalúa antes que los constraints),
 *     `deny` (42501 de la RLS), `nogrant` (sin GRANT), `blocked` (42501 de `assert_not_blocked`) o `trigger`. Cualquier otro
 *     error sale como `err:<sqlstate>`.
 *   - `storage/<actor>/<bucket>`: lo mismo sobre `storage.objects` de los nueve buckets.
 *   - `rpc/<actor>/<función>`: las diez RPC. `ok`, `blocked` (42501 con «bloqueada») o `err:<sqlstate>`.
 *   - `rpcRead/<actor>/<función>`: las trece funciones DEFINER que LEEN sin mirar el bloqueo (20261105150000), con las
 *     fixtures de la sonda (un lead con `lead_advisors`, un vehículo con cotización, reserva, carrocería y DUI, y una espera
 *     de repuestos de un vehículo y de una unidad China). `dato` (devolvió algo), `nada` (NULL o `false`), `vacío` (cero
 *     filas), `blocked` o `err:<sqlstate>`. Un bloqueado tiene que dar `nada` o `vacío`; un activo, lo mismo que antes.
 *   - `profiles/*`: lo que ve un bloqueado de `profiles` (su fila, no las otras) y que un dueño bloqueado no se desbloquea solo
 *     pero otro dueño activo sí.
 *   - `web/anon/<vista>`: lo que lee `anon` por las vistas de `web`. No cambia.
 *   - `facts`: `get_my_role()` de cada actor (no cambia: sigue diciendo «admin» de un admin bloqueado).
 *   - `coverage`: las tablas que quedaron vacías aun con las fixtures (ahí editar y borrar no miden nada).
 *   - `catalog`: el texto de cada candado, las «puertas abiertas» (una política permisiva para `authenticated` sin una
 *     RESTRICTIVE que mire `caller_is_blocked()` en ese comando), si cada RPC llama al guardia antes que a nada y los tres
 *     invariantes de la red (`invariants`): toda tabla de los esquemas expuestos con privilegios para `authenticated` tiene
 *     RLS, toda vista de `public` es `security_invoker` (y ninguna materializada se lee), y toda DEFINER ejecutable por
 *     `authenticated` llama al guardia o está clasificada en `bloqueo-api-definer.ts`. `invariantsSelfCheck` prueba, dentro
 *     de la propia sonda y con una tabla, una vista, una materializada y una DEFINER de prueba que se deshacen, que cada
 *     invariante las detecta.
 *
 * Los actores: dueño, admin, asesor, asesor bloqueado (el del seed), admin bloqueado (lo bloquea la sonda), un usuario sin fila
 * en `profiles`, `anon` y, al final, el mismo dueño bloqueado por la sonda (es el único del seed). Sólo texto fijo y banderas:
 * nada de uuids, fechas ni conteos que dependan del volumen, porque `snapshot-freshness.test.ts` regenera todo y compara
 * byte a byte.
 */

export type BloqueoCell = string

export interface BloqueoApiProbeSnapshot {
  /** `actor/tabla` → `leer|insertar|editar|borrar`. */
  rls: Record<string, BloqueoCell>
  /** `actor/bucket` → `leer|insertar|editar|borrar`. */
  storage: Record<string, BloqueoCell>
  /** `actor/función` → `ok`, `blocked` o `err:<sqlstate>`. */
  rpc: Record<string, BloqueoCell>
  /** `actor/función` → `dato`, `nada`, `vacío`, `blocked` o `err:<sqlstate>`: las trece DEFINER de lectura. */
  rpcRead: Record<string, BloqueoCell>
  /** Lo medido sobre `profiles` y el desbloqueo. */
  profiles: Record<string, BloqueoCell>
  /** Lo que lee `anon` por las vistas de `web`. */
  web: Record<string, BloqueoCell>
  facts: Record<string, unknown>
  coverage: {
    /** Tablas de `public` sin una sola fila al momento del barrido. */
    emptyTables: string[]
    /** Cuántas tablas recorrió el barrido. */
    tables: number
  }
  catalog: {
    /** Los candados (`no bloqueado`), por `schema.tabla.política`. */
    locks: Record<string, BloqueoPolicyRow>
    /** `schema.tabla:COMANDO` de cada puerta permisiva para `authenticated` sin candado. */
    unlockedDoors: string[]
    /** El texto del ayudante `caller_is_blocked()` y si es DEFINER. */
    helper: { exists: boolean; securityDefiner: boolean; body: string | null }
    /** Por RPC: ¿su primera sentencia es `perform public.assert_not_blocked()`? */
    rpcGuardFirst: Record<string, boolean>
    /** Los tres invariantes de la red (ver la cabecera). Los tres arreglos tienen que estar vacíos salvo `definerUnguarded`. */
    invariants: BloqueoInvariants
    /** ¿Cada invariante detecta un infractor de prueba? (tabla sin RLS, vista sin invoker, materializada, DEFINER sin guarda). */
    invariantsSelfCheck: Record<
      | 'tableWithoutRls'
      | 'viewWithoutInvoker'
      | 'matviewReadable'
      | 'definerUnguarded'
      | 'definerAnonExecutable',
      boolean
    >
  }
}

export interface BloqueoInvariants {
  /** `esquema.tabla` de los esquemas expuestos (public, web, graphql_public) con algún privilegio para `authenticated` y sin RLS. */
  tablesWithoutRls: string[]
  /** `public.vista` sin `security_invoker`. */
  viewsWithoutInvoker: string[]
  /** Vistas materializadas que `authenticated` puede leer. */
  matviewsReadable: string[]
  /** `esquema.función` DEFINER ejecutable por `authenticated` que no llama a `assert_not_blocked()` ni a `caller_is_blocked()`. */
  definerUnguarded: string[]
  /**
   * `esquema.función` DEFINER que `anon` puede ejecutar (directo, por PUBLIC o por `pg_default_acl`: `has_function_privilege`),
   * llame o no al guardia. Sin `auth.uid()` las guardas dejan pasar, así que si `anon` ejecutara una de las trece de lectura,
   * la guarda no la frenaría: cada una tiene que estar en `bloqueo-api-definer.ts` con su motivo.
   */
  definerAnonExecutable: string[]
}

export interface BloqueoPolicyRow {
  cmd: string
  permissive: string
  roles: string[]
  using: string | null
  withCheck: string | null
}

/** Los actores, en el orden en que se miden. `ownerBlocked` va último: bloquea al único dueño del seed. */
export const BLOQUEO_ACTORS = [
  'owner',
  'admin',
  'advisor',
  'advisorBlocked',
  'adminBlocked',
  'noProfile',
  'anon',
  'ownerBlocked',
] as const

/** Los activos y `anon`: no cambian en nada. */
export const BLOQUEO_UNCHANGED_ACTORS = [
  'owner',
  'admin',
  'advisor',
  'anon',
] as const

/** Los bloqueados: el asesor del seed, un admin y el dueño bloqueados por la sonda, y un usuario sin fila en `profiles`. */
export const BLOQUEO_BLOCKED_ACTORS = [
  'advisorBlocked',
  'adminBlocked',
  'ownerBlocked',
  'noProfile',
] as const

/** Las tres con perfil bloqueado de verdad (`assert_not_blocked()` las frena; la de sin perfil no). */
export const BLOQUEO_BLOCKED_WITH_PROFILE = [
  'advisorBlocked',
  'adminBlocked',
  'ownerBlocked',
] as const

/** Las diez RPC `SECURITY DEFINER` que escribían sin llamar a `assert_not_blocked()`. */
export const BLOQUEO_RPCS = [
  'grant_lead_portal_access',
  'revoke_lead_portal_access',
  'confirm_web_contact',
  'link_web_contact_to_lead',
  'next_invoice_number',
  'web_purge_old_events',
  'web_anonymize_stale_contact_requests',
  'web_expire_stale_requests',
  'trash_purge_due',
  'trash_storage_gc_dispatch',
] as const

/**
 * Las trece funciones DEFINER de LECTURA que `20261105140000` dejó fuera (docs/PENDIENTES.md, «Lo que quedó fuera») y que
 * `20261105150000` cierra con una guarda que no levanta nada: devuelven NULL, `false` o cero filas. `leads_safe` llama a
 * `get_lead_phone` por fila, y las demás las llaman funciones INVOKER que no pueden perder el EXECUTE de `authenticated`.
 */
export const BLOQUEO_READ_RPCS = [
  'get_lead_phone',
  'get_lead_phones',
  'get_vehicle_margin',
  'get_vehicle_estimate',
  'vehicle_reservation_summary',
  'vehicle_waits',
  'vehicle_wait_status',
  'china_unit_waits',
  'china_unit_wait_status',
  '_vehicle_customs_fact',
  '_vehicle_parts_wait',
  '_vehicle_bodywork_fact',
  'storage_object_refcount',
] as const

/**
 * El catálogo de venta, que queda fuera del candado de LECTURA (decisión del 2026-11-05): los tests de China y dealer afirman
 * que un bloqueado lee, la Red 3 de `trash-policies` prohíbe toda RESTRICTIVE en las imágenes, y un candado en
 * `dealer_vehicles` le quita el índice trigram a `search_dealer_vehicles` (el `LIKE` no es leakproof). Su escritura ya la
 * cierran sus propias políticas (`20261105120000`, `20261105130000`).
 */
export const BLOQUEO_READ_EXCEPTION_TABLES = [
  'catalog_vehicles',
  'catalog_vehicle_images',
  'catalog_vehicle_files',
  'catalog_categories',
  'office_vehicles',
  'office_vehicle_images',
  'dealer_vehicles',
  'dealer_vehicle_images',
] as const

/** Los tres buckets del catálogo de venta cuya lectura sigue abierta a un bloqueado. */
export const BLOQUEO_READ_EXCEPTION_BUCKETS = [
  'catalog',
  'catalog-files',
  'office',
] as const

export const BLOQUEO_BUCKETS = [
  'avatars',
  'catalog',
  'catalog-files',
  'dealer',
  'office',
  'quote-files',
  'vehicle-files',
  'web-articles',
  'web-testimonials',
] as const

const textArray = (list: readonly string[]): string =>
  `array[${list.map((c) => `'${c}'`).join(', ')}]::text[]`

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error de fixture aborta la sonda.
 */
export function bloqueoApiProbeSql(): string {
  const buckets = textArray(BLOQUEO_BUCKETS)
  const rpcs = textArray(BLOQUEO_RPCS)
  const rpcsRead = textArray(BLOQUEO_READ_RPCS)
  return `
begin;

create temp table _sonda_bl (payload jsonb) on commit drop;
create temp table _bl_r (n serial, kind text, key text, val jsonb) on commit drop;

-- Corre p_sql como p_actor (anon, o authenticated con p_uid) y devuelve una etiqueta fija. p_kind: 'sel' (un conteo),
-- 'ins'/'upd'/'del' (DML) o 'rpc' (una llamada). Siempre mide y deshace (RB000).
create function pg_temp.run(p_actor text, p_uid uuid, p_sql text, p_kind text) returns text
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_rows  bigint := 0;
  v_nz    bigint := 0;
  v_out   text;
begin
  begin
    perform set_config('request.jwt.claims',
      case when p_actor = 'anon' then '{"role":"anon"}'
           else jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
    -- Sin esto, el trigger de protección de storage.objects rechaza todo DELETE antes de que corra la política.
    perform set_config('storage.allow_delete_query', 'true', true);
    execute case when p_actor = 'anon' then 'set local role anon' else 'set local role authenticated' end;
    if p_kind = 'sel' then
      execute p_sql into v_rows;
    elsif p_kind = 'rpc' then
      execute p_sql;
    elsif p_kind = 'val' then
      -- p_sql devuelve UNA columna de texto, una fila por resultado. Se cuenta cuántas filas hay y cuántas dicen algo.
      execute format('select count(*), count(*) filter (where c is not null and c <> ''false'') from (%s) x(c)', p_sql)
        into v_rows, v_nz;
    else
      execute p_sql;
      get diagnostics v_rows = row_count;
    end if;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then
      v_out := case when p_kind = 'ins' then 'allow'
                    when p_kind = 'rpc' then 'ok'
                    when p_kind = 'val' then case when coalesce(v_rows, 0) = 0 then 'vacío'
                                                  when coalesce(v_nz, 0) = 0 then 'nada'
                                                  else 'dato' end
                    when coalesce(v_rows, 0) > 0 then 'rows'
                    else 'none' end;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
      v_out := case
        when v_state = '42501' and v_msg ~ 'row-level security' then 'deny'
        when v_state = '42501' and v_msg ~ 'permission denied' then 'nogrant'
        when v_state = '42501' and v_msg ~* 'bloquead' then 'blocked'
        when p_kind in ('rpc', 'val') then 'err:' || v_state
        when v_state = '42501' then 'trigger'
        when left(v_state, 2) = '23' then 'allow'
        else 'err:' || v_state
      end;
  end;
  -- Un INSERT que murió en un 23xxx puede haberlo hecho en un trigger BEFORE, que corre ANTES de evaluar la RLS: ahí
  -- «allow» no dice nada (a todos les da lo mismo). Se repite sin triggers de usuario (replica): si la RLS lo frena, es
  -- 'deny'. El NOT NULL y los CHECK siguen valiendo, así que un INSERT que la RLS deja pasar sigue dando 'allow'.
  if p_kind = 'ins' and v_out = 'allow' and v_state is not null then
    begin
      execute 'set local session_replication_role = replica';
      perform set_config('request.jwt.claims',
        case when p_actor = 'anon' then '{"role":"anon"}'
             else jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
      execute case when p_actor = 'anon' then 'set local role anon' else 'set local role authenticated' end;
      execute p_sql;
      raise exception 'sonda rollback' using errcode = 'RB000';
    exception
      when sqlstate 'RB000' then null;
      when others then
        if sqlstate = '42501' and sqlerrm ~ 'row-level security' then
          v_out := 'deny';
        end if;
    end;
  end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_out;
end
$f$;

create function pg_temp.rec(p_kind text, p_key text, p_val jsonb) returns void
language sql as $f$
  insert into _bl_r (kind, key, val) values (p_kind, p_key, p_val)
$f$;

-- Los tres invariantes de la red. Una función aparte para correrla dos veces: sobre el catálogo de verdad y, abajo, con
-- infractores de prueba (el autocontrol).
create function pg_temp.invariants() returns jsonb
language sql as $f$
  select jsonb_build_object(
    'tablesWithoutRls', (select coalesce(jsonb_agg(n.nspname || '.' || c.relname order by n.nspname, c.relname), '[]'::jsonb)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'web', 'graphql_public') and c.relkind in ('r', 'p') and not c.relrowsecurity
         and (has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
              or has_table_privilege('authenticated', c.oid, 'DELETE,TRUNCATE,TRIGGER'))),
    'viewsWithoutInvoker', (select coalesce(jsonb_agg(n.nspname || '.' || c.relname order by c.relname), '[]'::jsonb)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and not exists (select 1 from unnest(coalesce(c.reloptions, '{}'::text[])) o where o ~* '^security_invoker=(true|on)$')),
    'matviewsReadable', (select coalesce(jsonb_agg(n.nspname || '.' || c.relname order by n.nspname, c.relname), '[]'::jsonb)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'web', 'graphql_public') and c.relkind = 'm'
         and has_table_privilege('authenticated', c.oid, 'SELECT')),
    'definerUnguarded', (select coalesce(jsonb_agg(distinct n.nspname || '.' || p.proname), '[]'::jsonb)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'web', 'graphql_public') and p.prokind in ('f', 'p') and p.prosecdef
         and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
         and has_function_privilege('authenticated', p.oid, 'EXECUTE')
         and p.prosrc !~* '\\m(assert_not_blocked|caller_is_blocked)\\M'),
    'definerAnonExecutable', (select coalesce(jsonb_agg(distinct n.nspname || '.' || p.proname), '[]'::jsonb)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'web', 'graphql_public') and p.prokind in ('f', 'p') and p.prosecdef
         and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
         and has_function_privilege('anon', p.oid, 'EXECUTE')))
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_admin2 uuid;
  v_adv    uuid;
  v_blk    uuid;
  v_nop    constant uuid := '0b10c4ed-0000-4000-8000-00000000c47b';
  v_lead   uuid;
  v_category uuid;
  v_doctype  uuid;
  v_state  uuid;
  v_owners uuid[];
  v_o      uuid;
  v_k      integer := 0;
  v_vid    uuid;
  v_qid    uuid;
  v_decl   uuid;
  v_ship   uuid;
  v_conv   uuid;
  v_actor  record;
  v_t      record;
  v_b      text;
  v_name   text;
  v_actors jsonb;
  v_role   text;
  v_ocols  text[];
  v_upd    text;
  v_total  bigint;
  v_cells  text[];
  v_op     text;
  v_stmt   text;
  v_empty  text[] := '{}';
  v_ntables integer := 0;
  v_sel    text;
  v_args   jsonb;
  v_fn     text;
  v_rr     jsonb;
  v_rr_veh uuid;
  v_rr_pst uuid;
  v_rr_cst2 uuid;
  v_rr_cst uuid;
  v_rr_unit uuid;
  v_rr_prj uuid;
  v_rr_sql text;
  v_inv    jsonb;
  v_selfck jsonb;
  v_owner_names text[] := array[
    'created_by','author_id','advisor_id','owner_id','user_id','actor_id',
    'reporter_id','changed_by','uploaded_by','granted_by','linked_by',
    'shared_by','assigned_to','requested_by','sender_id','recipient_id'
  ];
begin
  select id into v_owner  from public.profiles where role = 'owner'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin  from public.profiles where role = 'admin'   and is_active and not is_blocked order by id limit 1;
  select id into v_admin2 from public.profiles where role = 'admin'   and is_active and not is_blocked and id <> v_admin order by id limit 1;
  select id into v_adv    from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_blk    from public.profiles where role = 'advisor' and is_blocked order by id limit 1;
  select id into v_lead   from public.leads where deleted_at is null order by created_at limit 1;
  select id into v_category from public.expense_categories where purpose_key is distinct from 'customs_taxes' order by id limit 1;
  select id into v_doctype from public.document_types order by id limit 1;
  select id into v_state from public.vehicle_states where allows_customs_declaration order by is_final, sort_order limit 1;
  if v_owner is null or v_admin is null or v_admin2 is null or v_adv is null or v_blk is null
     or v_lead is null or v_category is null or v_doctype is null or v_state is null then
    raise exception 'La sonda del bloqueo en la API necesita en el seed un owner, dos admin, un asesor activo y uno bloqueado, un lead vivo, una categoría de gasto, un tipo de documento y una fase';
  end if;
  if exists (select 1 from public.profiles where id = v_nop) then
    raise exception 'La sonda del bloqueo en la API usa % como usuario sin perfil, y ese perfil existe', v_nop;
  end if;

  -- ── Fixtures (como postgres: sin RLS) ───────────────────────────────────────
  -- Para que editar, borrar y leer midan algo en las tablas que el seed trae vacías. Las filas que dependen de un dueño
  -- (created_by, author_id, owner_id…) se crean para el dueño, para el asesor activo y para el bloqueado: así «editar lo
  -- propio» se mide también en el bloqueado, que es la fuga más obvia.
  update public.web_settings set show_china = true, show_office = true where id = 1;
  v_owners := array[v_owner, v_adv, v_blk];
  insert into public.customs_declarations (dui_number, tax_due_date) values ('SONDABL', current_date) returning id into v_decl;
  insert into public.shipments (reference, status, eta) values ('SONDABL', 'planned', now() + interval '1 day') returning id into v_ship;
  foreach v_o in array v_owners loop
    v_k := v_k + 1;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDABL' || v_k, 'SondaBloqueo' || v_k, 'Sonda', 'Bloqueo', v_o, v_o, v_state)
    returning id into v_vid;
    insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
    values (v_o, 'usa', 'preliminary', 'active', v_vid, 'SondaBloqueo' || v_k)
    returning id into v_qid;
    insert into public.events (title, starts_at, created_by) values ('SondaBloqueo' || v_k, now() + interval '1 day', v_o);
    insert into public.quote_comments (quote_id, author_id, body) values (v_qid, v_o, 'SondaBloqueo');
    insert into public.lead_tags (owner_id, name) values (v_o, 'SondaBloqueo' || v_k);
    insert into public.vehicle_follow_ups (vehicle_id, created_by, summary) values (v_vid, v_o, 'SondaBloqueo');
    insert into public.follow_ups (lead_id, advisor_id, summary) values (v_lead, v_o, 'SondaBloqueo' || v_k);
    insert into public.notifications (recipient_id, title) values (v_o, 'SondaBloqueo');
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (v_o, 'https://sonda.invalid/' || v_k, 'p', 'a');
    insert into public.quote_favorites (user_id, quote_id) values (v_o, v_qid);
    insert into public.lead_favorites (user_id, lead_id) values (v_o, v_lead);
    insert into public.lead_strikethroughs (user_id, lead_id) values (v_o, v_lead);
    insert into public.vehicle_interests (vehicle_id, lead_id, advisor_id) values (v_vid, v_lead, v_o);
    insert into public.vehicle_reservations (vehicle_id, lead_id, advisor_id, created_by) values (v_vid, v_lead, v_o, v_o);
    insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd) values (v_vid, v_lead, 'SondaBloqueo', v_o, 1);
    insert into public.vehicle_notes (vehicle_id, body) values (v_vid, 'SondaBloqueo');
    insert into public.vehicle_documents (vehicle_id, document_type_id) values (v_vid, v_doctype);
    insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount) values (v_vid, v_category, 'internal', 'usd', 1);
    insert into public.vehicle_state_history (vehicle_id, to_state_id) values (v_vid, v_state);
    insert into public.vehicle_transport (vehicle_id) values (v_vid);
    insert into public.vehicle_bodywork (vehicle_id, budget_amount) values (v_vid, 100);
    insert into public.vehicle_leads (vehicle_id, lead_id, linked_by) values (v_vid, v_lead, v_o);
    insert into public.quote_reports (quote_id, reporter_id) values (v_qid, v_o);
    insert into public.quote_attachments (quote_id, storage_path) values (v_qid, 'sonda-bl/adjunto' || v_k);
    insert into public.tasks (title, assignee_id, created_by) values ('SondaBloqueo' || v_k, v_o, v_o);
    insert into public.sales (lead_id, advisor_id, created_by) values (v_lead, v_o, v_o);
    insert into public.visited_items (user_id, kind, entity_id) values (v_o, 'lead', v_lead);
    insert into public.share_templates (name, doc, owner_id) values ('SondaBloqueo' || v_k, '{}'::jsonb, v_o);
    insert into public.quote_invoices (quote_id, number, customer_name, amount_usd) values (v_qid, v_k, 'SondaBloqueo', 1);
    insert into public.event_recipients (event_id, advisor_id)
    select e.id, v_o from public.events e where e.created_by = v_o and e.title = 'SondaBloqueo' || v_k;
    insert into public.lead_tag_assignments (lead_id, tag_id)
    select v_lead, t.id from public.lead_tags t where t.owner_id = v_o and t.name = 'SondaBloqueo' || v_k;
    insert into public.help_link_hidden (link_id, user_id) select h.id, v_o from public.help_links h order by h.id limit 1;
    insert into public.shipment_vehicles (shipment_id, vehicle_id) values (v_ship, v_vid);
    insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl, v_vid);
  end loop;
  insert into public.lead_phones (lead_id, phone) values (v_lead, '+59170000000');
  insert into public.web_contact_requests (ref_code, visitor_token, advisor_id) values ('SONDABL', 'sondabloqueovisitor0001', v_adv);
  insert into public.chat_conversations (kind, created_by) values ('direct', v_owner) returning id into v_conv;
  insert into public.chat_conversation_members (conversation_id, member_id) values (v_conv, v_owner), (v_conv, v_blk);
  insert into public.chat_messages (conversation_id, sender_id, body) values (v_conv, v_blk, 'SondaBloqueo');
  insert into public.web_testimonials (client_name, quote) values ('SondaBloqueo', 'SondaBloqueo');
  insert into public.web_articles (slug, title, body_html, category_id)
  select 'sonda-bloqueo', 'SondaBloqueo', '<p>x</p>', c.id from public.web_article_categories c order by c.id limit 1;
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/bloqueo-api-probe.ts', v_blk, now() + interval '30 days');

  -- Un objeto por bucket (los de avatars se crean por actor, más abajo).
  insert into storage.objects (bucket_id, name, owner_id)
  select b, 'sonda-bl/obj', 'sonda-bl' from unnest(${buckets}) b where b <> 'avatars';

  -- ── Las tablas vacías aun con fixtures ──────────────────────────────────────
  for v_t in
    select c.oid as reloid, c.relname as tbl
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
     order by c.relname
  loop
    v_ntables := v_ntables + 1;
    execute format('select count(*) from public.%I', v_t.tbl) into v_total;
    if v_total = 0 then
      v_empty := v_empty || v_t.tbl;
    end if;
  end loop;

  -- ── Las vistas de web, como anon ───────────────────────────────────────────
  for v_t in select c.relname as tbl from pg_class c
              where c.relnamespace = 'web'::regnamespace and c.relkind = 'v' order by c.relname loop
    perform pg_temp.rec('web', 'anon/' || v_t.tbl, to_jsonb(pg_temp.run('anon', null,
      format('select count(*) from web.%I', v_t.tbl), 'sel')));
  end loop;

  -- ownerBlocked va último: bloquea al único dueño del seed, después de haberlo medido activo.
  v_actors := jsonb_build_array(
    jsonb_build_object('name', 'owner',          'role', 'authenticated', 'uid', v_owner,  'block', false),
    jsonb_build_object('name', 'admin',          'role', 'authenticated', 'uid', v_admin,  'block', false),
    jsonb_build_object('name', 'advisor',        'role', 'authenticated', 'uid', v_adv,    'block', false),
    jsonb_build_object('name', 'advisorBlocked', 'role', 'authenticated', 'uid', v_blk,    'block', false),
    jsonb_build_object('name', 'adminBlocked',   'role', 'authenticated', 'uid', v_admin2, 'block', true),
    jsonb_build_object('name', 'noProfile',      'role', 'authenticated', 'uid', v_nop,    'block', false),
    jsonb_build_object('name', 'anon',           'role', 'anon',          'uid', null,     'block', false),
    jsonb_build_object('name', 'ownerBlocked',   'role', 'authenticated', 'uid', v_owner,  'block', true));

  for v_actor in select a->>'name' as name, a->>'role' as role, nullif(a->>'uid', '')::uuid as uid, (a->>'block')::boolean as block
                   from jsonb_array_elements(v_actors) a loop
    if v_actor.block then
      update public.profiles set is_blocked = true where id = v_actor.uid;
    end if;

    if v_actor.role = 'authenticated' then
      perform set_config('request.jwt.claims', jsonb_build_object('sub', v_actor.uid, 'role', 'authenticated')::text, true);
      v_role := public.get_my_role()::text;
      perform set_config('request.jwt.claims', '', true);
      perform pg_temp.rec('facts', 'getMyRole/' || v_actor.name, to_jsonb(v_role));
      perform pg_temp.rec('facts', 'isBlocked/' || v_actor.name,
        to_jsonb((select p.is_blocked from public.profiles p where p.id = v_actor.uid)));
    end if;

    -- ── RLS: todas las tablas de public × leer, insertar, editar, borrar ──────
    -- La técnica de scripts/rbac-smoke.sql: el INSERT llena las columnas de propiedad con auth.uid() y deja el resto en
    -- DEFAULT, así que casi siempre termina en un NOT NULL/FK (23xxx), y eso es la señal de que la RLS lo dejó pasar.
    for v_t in
      select c.oid as reloid, c.relname as tbl
        from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
       order by c.relname
    loop
      select array_agg(x.attname order by x.attname) into v_ocols
        from pg_attribute x
       where x.attrelid = v_t.reloid and x.attnum > 0 and not x.attisdropped
         and x.atttypid = 'uuid'::regtype and x.attname = any (v_owner_names)
         and x.attgenerated = '' and x.attidentity = '';
      select x.attname into v_upd
        from pg_attribute x
       where x.attrelid = v_t.reloid and x.attnum > 0 and not x.attisdropped
         and x.attgenerated = '' and x.attidentity = ''
         and not exists (select 1 from pg_index i where i.indrelid = v_t.reloid and i.indisprimary and x.attnum = any (i.indkey::int2[]))
       order by x.attnum limit 1;
      if v_upd is null then
        select x.attname into v_upd
          from pg_attribute x
         where x.attrelid = v_t.reloid and x.attnum > 0 and not x.attisdropped
           and x.attgenerated = '' and x.attidentity = ''
         order by x.attnum limit 1;
      end if;

      v_cells := array[
        pg_temp.run(v_actor.role, v_actor.uid, format('select count(*) from public.%I', v_t.tbl), 'sel'),
        pg_temp.run(v_actor.role, v_actor.uid,
          case when v_ocols is null
               then format('insert into public.%I default values', v_t.tbl)
               else format('insert into public.%I (%s) values (%s)', v_t.tbl,
                      (select string_agg(quote_ident(c), ', ' order by c) from unnest(v_ocols) c),
                      (select string_agg('auth.uid()', ', ') from unnest(v_ocols) c))
          end, 'ins'),
        pg_temp.run(v_actor.role, v_actor.uid, format('update public.%I set %I = %I', v_t.tbl, v_upd, v_upd), 'upd'),
        pg_temp.run(v_actor.role, v_actor.uid, format('delete from public.%I', v_t.tbl), 'del')];
      perform pg_temp.rec('rls', v_actor.name || '/' || v_t.tbl, to_jsonb(array_to_string(v_cells, '|')));
    end loop;

    -- ── storage.objects: leer, subir, modificar y borrar, en cada bucket ──────
    foreach v_b in array ${buckets} loop
      if v_b = 'avatars' then
        v_name := coalesce(v_actor.uid::text, 'sonda-bl') || '/obj';
        insert into storage.objects (bucket_id, name, owner_id) values (v_b, v_name, 'sonda-bl')
        on conflict do nothing;
      else
        v_name := 'sonda-bl/obj';
      end if;
      v_cells := array[
        pg_temp.run(v_actor.role, v_actor.uid, format('select count(*) from storage.objects where bucket_id = %L and name = %L', v_b, v_name), 'sel'),
        pg_temp.run(v_actor.role, v_actor.uid, format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, ''sonda-bl'')', v_b,
          case when v_b = 'avatars' then coalesce(v_actor.uid::text, 'sonda-bl') || '/nuevo' else 'sonda-bl/nuevo-' || v_actor.name end), 'ins'),
        pg_temp.run(v_actor.role, v_actor.uid, format('update storage.objects set metadata = metadata where bucket_id = %L and name = %L', v_b, v_name), 'upd'),
        pg_temp.run(v_actor.role, v_actor.uid, format('delete from storage.objects where bucket_id = %L and name = %L', v_b, v_name), 'del')];
      perform pg_temp.rec('storage', v_actor.name || '/' || v_b, to_jsonb(array_to_string(v_cells, '|')));
    end loop;

    -- ── Las diez RPC ──────────────────────────────────────────────────────────
    if v_actor.role = 'authenticated' then
      foreach v_fn in array ${rpcs} loop
        perform pg_temp.rec('rpc', v_actor.name || '/' || v_fn, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
          case v_fn
            when 'grant_lead_portal_access' then format('select public.grant_lead_portal_access(%L, ''claveSonda123'')', v_lead)
            when 'revoke_lead_portal_access' then format('select public.revoke_lead_portal_access(%L)', v_lead)
            when 'confirm_web_contact' then 'select public.confirm_web_contact(''SONDABL'')'
            when 'link_web_contact_to_lead' then format('select public.link_web_contact_to_lead(''SONDABL'', %L)', v_lead)
            when 'next_invoice_number' then 'select public.next_invoice_number(''SONDA'')'
            when 'web_purge_old_events' then 'select public.web_purge_old_events()'
            when 'web_anonymize_stale_contact_requests' then 'select public.web_anonymize_stale_contact_requests()'
            when 'web_expire_stale_requests' then 'select public.web_expire_stale_requests(1)'
            when 'trash_purge_due' then 'select public.trash_purge_due(0)'
            when 'trash_storage_gc_dispatch' then 'select public.trash_storage_gc_dispatch()'
          end, 'rpc')));
      end loop;
    end if;

    -- ── Las trece funciones DEFINER de lectura ────────────────────────────────
    -- Con sus fixtures (como postgres, dentro de una subtransacción que se deshace: no tocan las celdas de arriba ni de
    -- abajo). Las celdas se juntan en una variable, porque el deshacer también borraría lo que se anotó en _bl_r.
    if v_actor.role = 'authenticated' then
      v_rr := '{}'::jsonb;
      begin
        select id into v_rr_veh from public.vehicles where lot = 'SONDABL1';
        select wait_part_state_id into v_rr_pst
          from public.vehicle_state_requirements where kind = 'wait' order by id limit 1;
        insert into public.lead_advisors (lead_id, advisor_id, access_type)
        select v_lead, x, 'shared' from unnest(array[v_owner, v_admin, v_admin2, v_adv, v_blk]) x
        on conflict (lead_id, advisor_id) do update set revoked_at = null;
        insert into public.part_projects (vehicle_label, client_name, vehicle_id, kind)
        values ('SondaBL', 'SondaBL', v_rr_veh, 'vehicle') returning id into v_rr_prj;
        insert into public.part_items (project_id, description, current_state_id) values (v_rr_prj, 'SondaBL', v_rr_pst);
        -- La unidad está en una fase anterior a la de la espera (si no, la espera «ya pasó» y no se lista).
        insert into public.china_unit_states (name, sort_order) values ('SondaBL espera', 2000) returning id into v_rr_cst;
        insert into public.china_unit_states (name, sort_order) values ('SondaBL actual', 1000) returning id into v_rr_cst2;
        insert into public.china_units (model_label, client_name, current_state_id)
        values ('SondaBL', 'SondaBL', v_rr_cst2) returning id into v_rr_unit;
        insert into public.china_unit_state_requirements (state_id, kind, wait_part_state_id) values (v_rr_cst, 'wait', v_rr_pst);
        insert into public.part_projects (vehicle_label, client_name, china_unit_id, kind)
        values ('SondaBLc', 'SondaBLc', v_rr_unit, 'vehicle') returning id into v_rr_prj;
        insert into public.part_items (project_id, description, current_state_id) values (v_rr_prj, 'SondaBL', v_rr_pst);

        foreach v_fn in array ${rpcsRead} loop
          v_rr_sql := case v_fn
            when 'get_lead_phone' then format('select public.get_lead_phone(%L)::text', v_lead)
            when 'get_lead_phones' then format('select public.get_lead_phones(%L)::text', v_lead)
            when 'get_vehicle_margin' then format('select public.get_vehicle_margin(%L)::text', v_rr_veh)
            when 'get_vehicle_estimate' then format('select public.get_vehicle_estimate(%L)::text', v_rr_veh)
            when 'vehicle_reservation_summary' then format('select public.vehicle_reservation_summary(%L)::text', v_rr_veh)
            when 'vehicle_waits' then format('select to_jsonb(f)::text from public.vehicle_waits(array[%L]::uuid[]) f', v_rr_veh)
            when 'vehicle_wait_status' then format('select to_jsonb(f)::text from public.vehicle_wait_status(array[%L]::uuid[]) f', v_rr_veh)
            when 'china_unit_waits' then format('select to_jsonb(f)::text from public.china_unit_waits(array[%L]::uuid[]) f', v_rr_unit)
            when 'china_unit_wait_status' then format('select to_jsonb(f)::text from public.china_unit_wait_status(array[%L]::uuid[]) f', v_rr_unit)
            when '_vehicle_customs_fact' then format('select public._vehicle_customs_fact(%L, ''customs.dui'')::text', v_rr_veh)
            when '_vehicle_parts_wait' then format('select to_jsonb(f)::text from public._vehicle_parts_wait(%L, %L) f', v_rr_veh, v_rr_pst)
            when '_vehicle_bodywork_fact' then format('select public._vehicle_bodywork_fact(%L, ''bodywork.budget'')::text', v_rr_veh)
            when 'storage_object_refcount' then 'select public.storage_object_refcount(''quote-files'', ''sonda-bl/adjunto1'')::text'
          end;
          v_rr := v_rr || jsonb_build_object(v_actor.name || '/' || v_fn,
            pg_temp.run(v_actor.role, v_actor.uid, v_rr_sql, 'val'));
        end loop;
        raise exception 'sonda rollback' using errcode = 'RB002';
      exception
        when sqlstate 'RB002' then null;
      end;
      for v_fn in select jsonb_object_keys(v_rr) loop
        perform pg_temp.rec('rpcRead', v_fn, v_rr -> v_fn);
      end loop;
    end if;

    -- ── profiles: qué ve un bloqueado de la tabla ─────────────────────────────
    if v_actor.role = 'authenticated' then
      perform pg_temp.rec('profiles', 'propia/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('select count(*) from public.profiles where id = %L', v_actor.uid), 'sel')));
      perform pg_temp.rec('profiles', 'otras/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('select count(*) from public.profiles where id <> %L', v_actor.uid), 'sel')));
    end if;

    -- El bloqueado no se desbloquea solo (UPDATE directo, RPC) ni toca el perfil de otro.
    if v_actor.name in ('advisorBlocked', 'adminBlocked', 'ownerBlocked') then
      perform pg_temp.rec('profiles', 'desbloquearseUpdate/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('update public.profiles set is_blocked = false where id = %L', v_actor.uid), 'upd')));
      perform pg_temp.rec('profiles', 'desbloquearseRpc/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('select public.set_user_blocked(%L, false)', v_actor.uid), 'rpc')));
      perform pg_temp.rec('profiles', 'editarOtroUpdate/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('update public.profiles set full_name = full_name where id = %L', v_adv), 'upd')));
      perform pg_temp.rec('profiles', 'editarAvatarPropio/' || v_actor.name, to_jsonb(pg_temp.run(v_actor.role, v_actor.uid,
        format('update public.profiles set full_name = full_name where id = %L', v_actor.uid), 'upd')));
    end if;
  end loop;

  -- ── Otro dueño ACTIVO sí desbloquea al dueño bloqueado ────────────────────
  -- admin2 (bloqueado por la sonda) se desbloquea y se asciende a dueño, como postgres. El dueño del seed sigue bloqueado.
  update public.profiles set is_blocked = false, role = 'owner' where id = v_admin2;
  perform pg_temp.rec('profiles', 'otroDuenoDesbloquea/update', to_jsonb(pg_temp.run('authenticated', v_admin2,
    format('update public.profiles set is_blocked = false where id = %L', v_owner), 'upd')));
  perform pg_temp.rec('profiles', 'otroDuenoDesbloquea/rpc', to_jsonb(pg_temp.run('authenticated', v_admin2,
    format('select public.set_user_blocked(%L, false)', v_owner), 'rpc')));

  -- ── El autocontrol de los invariantes: un infractor de cada clase, que se deshace ─────────────────────────────
  begin
    create table public._sonda_sin_rls (id integer);
    create view public._sonda_vista_sin_invoker as select 1 as x;
    create materialized view public._sonda_matview as select 1 as x;
    grant select on public._sonda_matview to authenticated;
    create function public._sonda_definer_sin_guarda() returns integer language sql security definer set search_path = public as 'select 1';
    grant execute on function public._sonda_definer_sin_guarda() to authenticated;
    create function public._sonda_definer_para_anon() returns integer language sql security definer set search_path = public as 'select 1';
    grant execute on function public._sonda_definer_para_anon() to anon;
    v_inv := pg_temp.invariants();
    raise exception 'sonda rollback' using errcode = 'RB003';
  exception
    when sqlstate 'RB003' then null;
  end;
  v_selfck := jsonb_build_object(
    'tableWithoutRls', v_inv -> 'tablesWithoutRls' @> '"public._sonda_sin_rls"'::jsonb,
    'viewWithoutInvoker', v_inv -> 'viewsWithoutInvoker' @> '"public._sonda_vista_sin_invoker"'::jsonb,
    'matviewReadable', v_inv -> 'matviewsReadable' @> '"public._sonda_matview"'::jsonb,
    'definerUnguarded', v_inv -> 'definerUnguarded' @> '"public._sonda_definer_sin_guarda"'::jsonb,
    'definerAnonExecutable', v_inv -> 'definerAnonExecutable' @> '"public._sonda_definer_para_anon"'::jsonb);

  insert into _sonda_bl (payload) values (jsonb_build_object(
    'rls', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'rls'),
    'storage', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'storage'),
    'rpc', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'rpc'),
    'rpcRead', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'rpcRead'),
    'profiles', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'profiles'),
    'web', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'web'),
    'facts', (select coalesce(jsonb_object_agg(key, val), '{}'::jsonb) from _bl_r where kind = 'facts'),
    'coverage', jsonb_build_object('emptyTables', to_jsonb(v_empty), 'tables', v_ntables),
    'catalog', jsonb_build_object(
      'locks', (select coalesce(jsonb_object_agg(p.schemaname || '.' || p.tablename || '.' || p.policyname,
                  jsonb_build_object('cmd', p.cmd, 'permissive', p.permissive, 'roles', to_jsonb(p.roles::text[]),
                                     'using', p.qual, 'withCheck', p.with_check)), '{}'::jsonb)
                  from pg_policies p
                 where p.schemaname in ('public', 'storage')
                   and (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) like '%caller_is_blocked%'),
      'unlockedDoors', (select coalesce(jsonb_agg(d order by d), '[]'::jsonb) from (
                  select distinct p.schemaname || '.' || p.tablename || ':' || c as d
                    from pg_policies p
                   cross join lateral unnest(case when p.cmd = 'ALL' then array['SELECT','INSERT','UPDATE','DELETE'] else array[p.cmd] end) c
                   where p.schemaname in ('public', 'storage') and p.permissive = 'PERMISSIVE'
                     and (p.roles && array['authenticated', 'public']::name[])
                     and btrim(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) not in ('false', 'false false')
                     and not exists (
                       select 1 from pg_policies r
                        where r.schemaname = p.schemaname and r.tablename = p.tablename and r.permissive = 'RESTRICTIVE'
                          and (r.cmd = c or r.cmd = 'ALL') and (r.roles && array['authenticated', 'public']::name[])
                          and (coalesce(r.qual, '') || ' ' || coalesce(r.with_check, '')) like '%caller_is_blocked%')) x),
      'helper', jsonb_build_object(
        'exists', exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'caller_is_blocked'),
        'securityDefiner', coalesce((select prosecdef from pg_proc where pronamespace = 'public'::regnamespace and proname = 'caller_is_blocked'), false),
        'body', (select regexp_replace(prosrc, '\\s+', ' ', 'g') from pg_proc where pronamespace = 'public'::regnamespace and proname = 'caller_is_blocked')),
      'invariants', pg_temp.invariants(),
      'invariantsSelfCheck', v_selfck,
      'rpcGuardFirst', (select coalesce(jsonb_object_agg(f.proname,
                  regexp_replace(f.prosrc, '^.*?\\mbegin\\M', '', 'i') ~* '^\\s*perform\\s+public\\.assert_not_blocked\\(\\)\\s*;'), '{}'::jsonb)
                  from pg_proc f where f.pronamespace = 'public'::regnamespace and f.proname = any (${rpcs})))));
end
$sonda$;

select payload::text from _sonda_bl;

rollback;
`
}

export function parseBloqueoApiProbe(raw: string): BloqueoApiProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del bloqueo en la API no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as BloqueoApiProbeSnapshot
}
