/**
 * La sonda de los HIJOS de la papelera (docs/papelera-vehiculos.md §2.2,
 * etapa 3b): una sonda de comportamiento, hermana de la de la Red 1
 * (`trash-probe.ts`), que no se toca.
 *
 * POR QUÉ COMPORTAMIENTO. Un hijo está en la papelera porque su padre lo
 * está: lo esconde una política RESTRICTIVE con un EXISTS al padre, y ese
 * EXISTS corre con la RLS del padre y se combina con AND con cada permisiva
 * del hijo. Que el texto de la política sea el correcto (la Red 3 lo fija) no
 * dice qué ve cada usuario. Se mide.
 *
 * QUÉ HACE. Dentro de un `BEGIN … ROLLBACK` sobre la base local:
 *   1. Siembra dos vehículos USA y dos cotizaciones: uno de cada uno queda
 *      VIVO y el otro va a la papelera. Cuelga de cada padre una fila de cada
 *      hijo `restrictiva` de `TRASH_FOREIGN_KEYS`.
 *   2. ANTES y DESPUÉS de mandar el segundo a la papelera, un admin lee cada
 *      fixture. El hijo del vivo se ve siempre; el del otro, sólo antes
 *      (control positivo: si antes no se ve, el «después: ausente» no prueba
 *      nada, y el test pide ajustar el fixture).
 *   3. EL DIFERENCIAL — el 99 % de las filas. Con la papelera ya marcada, lee
 *      cada hijo como CADA usuario de la base (owner, admins, asesores), una
 *      vez con las políticas como están y otra con las RESTRICTIVE de padre
 *      borradas (dentro de la transacción). Toda fila que esas políticas le
 *      esconden a alguien tiene que tener su padre en la papelera: una sola
 *      con el padre VIVO es alguien que dejó de ver algo que veía.
 *   4. Los notificadores de cron, SIN usuario (como `postgres` desde pg_cron,
 *      sin jwt): una DUI y un embarque mixtos (un vehículo vivo y uno en la
 *      papelera) y otros dos con un solo vehículo, que va a la papelera.
 *   5. Las RPC que escriben un hijo por id, como el owner: sobre el hijo del
 *      vivo (control positivo: tiene que andar) y sobre el del que está en la
 *      papelera (tiene que rechazar con mensaje, no escribir en silencio).
 *
 * DETERMINISTA: ids y marcadores nacen y mueren en la transacción; al
 * snapshot llegan booleanos, conteos de los fixtures y mensajes de error, así
 * que `snapshot-freshness` puede regenerarlo y compararlo byte a byte.
 */
import { restrictiveTrashChildren } from './manifest'

export interface TrashChildCell {
  before: boolean
  after: boolean
}

export interface TrashChildDifferential {
  /** Algún usuario vio al menos una fila del hijo sin las RESTRICTIVE. */
  compared: boolean
  /** Las RESTRICTIVE le escondieron a alguien una fila de un padre VIVO. */
  liveParentRowsHidden: boolean
  /** …y una de un padre en la papelera (control positivo del diferencial). */
  trashedParentRowsHidden: boolean
}

export interface TrashCronRun {
  /** Lo que la notificación de la DUI/embarque mixto dice que ampara. */
  mixedCount: number | null
  /** Se notificó la DUI/embarque cuyo único vehículo está en la papelera. */
  onlyTrashedNotified: boolean
}

export interface TrashCronProbe {
  /** Corrió sin `auth.uid()`, como desde pg_cron. */
  withoutUser: boolean
  before: TrashCronRun
  after: TrashCronRun
}

/** `'ok'` o el mensaje del error. */
export interface TrashWriterProbe {
  live: string
  trashed: string
}

export const TRASH_CHILD_WRITERS = [
  'delete_vehicle_document',
  'delete_vehicle_expense',
  'set_payment_refund',
] as const
export type TrashChildWriter = (typeof TRASH_CHILD_WRITERS)[number]

export interface TrashChildrenProbeSnapshot {
  /** Por hijo `restrictiva`: su fixture, leído por un admin. */
  children: Record<string, { live: TrashChildCell; trashed: TrashChildCell }>
  /** Por hijo `restrictiva`: el diferencial sobre toda la base. */
  differential: Record<string, TrashChildDifferential>
  /** Roles de los usuarios con los que se hizo el diferencial. */
  rolesCompared: string[]
  cron: {
    customsTaxDue: TrashCronProbe
    shipmentEtaDue: TrashCronProbe
  }
  writers: Record<TrashChildWriter, TrashWriterProbe>
}

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON de `_sonda_hijos`. Cualquier error aborta la
 * transacción y el generador falla — nunca queda nada escrito.
 */
export function trashChildrenProbeSql(): string {
  const children = sqlLiteral(
    JSON.stringify(
      restrictiveTrashChildren().map(({ table, column, policy }) => ({
        tabla: table,
        columna: column,
        politica: policy,
      })),
    ),
  )
  return `
begin;

create temp table _sonda_hijos (payload jsonb) on commit drop;

do $sonda$
declare
  v_children constant jsonb := ${children}::jsonb;
  v_tag      constant text  := substr(md5(clock_timestamp()::text || random()::text), 1, 12);
  v_owner    uuid;
  v_admin    uuid;
  v_lead     uuid;
  v_state    uuid;
  v_category uuid;
  v_doctype  uuid;
  v_batch    uuid;
  v_id       uuid;
  v_vehicle  jsonb := '{}'::jsonb;  -- lado → vehículo  (live · trashed · lonely)
  v_quote    jsonb := '{}'::jsonb;  -- lado → cotización (live · trashed)
  v_parent   jsonb := '{}'::jsonb;  -- hijo → tabla padre
  v_fixture  jsonb;                 -- los padres del hijo que se está leyendo
  v_pay      jsonb := '{}'::jsonb;  -- lado → pago
  v_exp      jsonb := '{}'::jsonb;  -- lado → gasto
  v_doc      jsonb := '{}'::jsonb;  -- lado → documento
  v_decl     uuid;
  v_decl_lonely uuid;
  v_ship     uuid;
  v_ship_lonely uuid;
  v_side     text;
  v_phase    text;
  v_child    record;
  v_profile  uuid;
  v_rows     jsonb;
  v_with     jsonb := '{}'::jsonb;
  v_without  jsonb := '{}'::jsonb;
  v_hidden   text[];
  v_live_hidden  boolean;
  v_trash_hidden boolean;
  v_l        boolean;
  v_t        boolean;
  v_compared boolean;
  v_obs      jsonb := '{}'::jsonb;  -- fase → hijo → { live, trashed }
  v_cron     jsonb := '{}'::jsonb;  -- fase → { customsTaxDue, shipmentEtaDue }
  v_nouser   boolean;
  v_diff     jsonb := '{}'::jsonb;
  v_writers  jsonb := '{}'::jsonb;
  v_out      text;
  v_fn       text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  select id into v_lead from public.leads where deleted_at is null order by created_at limit 1;
  select id into v_category from public.expense_categories order by id limit 1;
  select id into v_doctype from public.document_types order by id limit 1;
  select id into v_state from public.vehicle_states order by is_initial desc, sort_order limit 1;
  if v_owner is null or v_admin is null or v_lead is null or v_category is null
     or v_doctype is null or v_state is null then
    raise exception 'La sonda de hijos de la papelera necesita en la base local (supabase/seed) un owner y un admin activos, un lead vivo, una categoría de gasto, un tipo de documento y una fase.';
  end if;

  -- El padre de cada hijo, del catálogo (la FK que nombra TRASH_FOREIGN_KEYS).
  for v_child in select * from jsonb_to_recordset(v_children) as x(tabla text, columna text, politica text) loop
    v_parent := v_parent || jsonb_build_object(v_child.tabla, (
      select cf.relname
        from pg_constraint c
        join pg_class ch on ch.oid = c.conrelid and ch.relnamespace = 'public'::regnamespace
        join pg_class cf on cf.oid = c.confrelid
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and cardinality(c.conkey) = 1
         and ch.relname = v_child.tabla and a.attname = v_child.columna));
  end loop;

  -- ── Fixtures ────────────────────────────────────────────────────────────
  -- live: se queda vivo. trashed: va a la papelera. lonely: va a la papelera
  -- y es el único vehículo de su DUI y de su embarque (notificadores de cron).
  foreach v_side in array array['live', 'trashed', 'lonely'] loop
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAH' || v_tag || v_side, 'SondaHijos' || v_tag || v_side, 'Sonda', 'Hijos',
            v_owner, v_owner, v_state)
    returning id into v_id;
    v_vehicle := v_vehicle || jsonb_build_object(v_side, v_id);
  end loop;
  foreach v_side in array array['live', 'trashed'] loop
    insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
    values (v_owner, 'usa', 'preliminary', 'active', (v_vehicle->>v_side)::uuid,
            'SondaHijos' || v_tag || v_side)
    returning id into v_id;
    v_quote := v_quote || jsonb_build_object(v_side, v_id);
  end loop;

  -- La DUI y el embarque mixtos (live + trashed) vencen hoy / llegan mañana;
  -- los «solitarios» amparan sólo al lonely.
  insert into public.customs_declarations (dui_number, tax_due_date)
  values ('SONDAH' || v_tag || 'mixta', current_date) returning id into v_decl;
  insert into public.customs_declarations (dui_number, tax_due_date)
  values ('SONDAH' || v_tag || 'sola', current_date) returning id into v_decl_lonely;
  insert into public.shipments (reference, status, eta)
  values ('SONDAH' || v_tag || 'mixto', 'planned', now() + interval '1 day') returning id into v_ship;
  insert into public.shipments (reference, status, eta)
  values ('SONDAH' || v_tag || 'solo', 'planned', now() + interval '1 day') returning id into v_ship_lonely;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id)
  values (v_decl_lonely, (v_vehicle->>'lonely')::uuid);
  insert into public.shipment_vehicles (shipment_id, vehicle_id)
  values (v_ship_lonely, (v_vehicle->>'lonely')::uuid);

  -- Una fila de cada hijo bajo cada padre. Un hijo nuevo en TRASH_FOREIGN_KEYS
  -- sin su INSERT acá sale «no se ve antes» y el test pide agregarlo.
  foreach v_side in array array['live', 'trashed'] loop
    v_id := (v_vehicle->>v_side)::uuid;

    insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd)
    values (v_id, v_lead, 'SondaHijos' || v_tag, v_owner, 1)
    returning jsonb_build_object(v_side, id) into v_rows;
    v_pay := v_pay || v_rows;

    insert into public.vehicle_reservations (vehicle_id, lead_id, advisor_id, created_by)
    values (v_id, v_lead, v_owner, v_owner);

    insert into public.vehicle_follow_ups (vehicle_id, created_by, summary)
    values (v_id, v_owner, 'SondaHijos' || v_tag);

    insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount)
    values (v_id, v_category, 'internal', 'usd', 1)
    returning jsonb_build_object(v_side, id) into v_rows;
    v_exp := v_exp || v_rows;

    insert into public.vehicle_documents (vehicle_id, document_type_id)
    values (v_id, v_doctype)
    returning jsonb_build_object(v_side, id) into v_rows;
    v_doc := v_doc || v_rows;

    insert into public.vehicle_state_history (vehicle_id, to_state_id)
    values (v_id, v_state);

    insert into public.shipment_vehicles (shipment_id, vehicle_id) values (v_ship, v_id);

    insert into public.vehicle_transport (vehicle_id) values (v_id);

    insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl, v_id);

    insert into public.vehicle_interests (vehicle_id, lead_id, advisor_id)
    values (v_id, v_lead, v_owner);

    insert into public.quote_reports (quote_id, reporter_id)
    values ((v_quote->>v_side)::uuid, v_admin);
  end loop;

  -- ── Antes y después ─────────────────────────────────────────────────────
  foreach v_phase in array array['before', 'after'] loop
    if v_phase = 'after' then
      -- Mandar a la papelera: UPDATE directo, como la sonda de la Red 1
      -- (todavía no hay RPC). Los hijos no se tocan: se esconden por el padre.
      insert into public.trash_batches (kind, note, created_by, purge_after)
      values ('single', 'sonda de test/sql-parity/trash-children-probe.ts', v_owner, now() + interval '30 days')
      returning id into v_batch;
      update public.vehicles
         set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch
       where id in ((v_vehicle->>'trashed')::uuid, (v_vehicle->>'lonely')::uuid);
      update public.quotes
         set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch
       where id = (v_quote->>'trashed')::uuid;
    end if;

    -- Cada fixture, leído por un admin.
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_rows := '{}'::jsonb;
    for v_child in select * from jsonb_to_recordset(v_children) as x(tabla text, columna text, politica text) loop
      v_fixture := case v_parent->>v_child.tabla when 'quotes' then v_quote else v_vehicle end;
      set local role authenticated;
      execute format('select exists (select 1 from public.%I where %I = $1)', v_child.tabla, v_child.columna)
        into v_l using (v_fixture->>'live')::uuid;
      execute format('select exists (select 1 from public.%I where %I = $1)', v_child.tabla, v_child.columna)
        into v_t using (v_fixture->>'trashed')::uuid;
      reset role;
      v_rows := v_rows || jsonb_build_object(v_child.tabla, jsonb_build_object('live', v_l, 'trashed', v_t));
    end loop;
    perform set_config('request.jwt.claims', '', true);
    v_obs := v_obs || jsonb_build_object(v_phase, v_rows);

    -- Los notificadores de cron, como desde pg_cron: rol postgres, sin jwt.
    -- La ventana de 24 h de cada uno se vacía entre fases borrando lo que la
    -- fase anterior notificó sobre los fixtures.
    delete from public.notifications
     where ref_id in (v_decl, v_decl_lonely, v_ship, v_ship_lonely);
    v_nouser := auth.uid() is null;
    perform public.notify_customs_tax_due();
    perform public.notify_shipment_eta_due();
    v_cron := v_cron || jsonb_build_object(v_phase, jsonb_build_object(
      'withoutUser', v_nouser,
      'customsTaxDue', jsonb_build_object(
        'mixedCount', (select substring(n.body from 'Ampara ([0-9]+) veh')::int
                         from public.notifications n
                        where n.type = 'customs_tax_due' and n.ref_id = v_decl
                        order by n.created_at limit 1),
        'onlyTrashedNotified', exists (select 1 from public.notifications n
                                        where n.type = 'customs_tax_due' and n.ref_id = v_decl_lonely)),
      'shipmentEtaDue', jsonb_build_object(
        'mixedCount', (select substring(n.body from 'Consolida ([0-9]+) veh')::int
                         from public.notifications n
                        where n.type = 'shipment_eta_due' and n.ref_id = v_ship
                        order by n.created_at limit 1),
        'onlyTrashedNotified', exists (select 1 from public.notifications n
                                        where n.type = 'shipment_eta_due' and n.ref_id = v_ship_lonely))));
  end loop;

  -- ── El diferencial: cada usuario, con y sin las RESTRICTIVE de padre ────
  -- Filas identificadas por ctid: nada las actualiza entre las dos lecturas.
  foreach v_phase in array array['with', 'without'] loop
    if v_phase = 'without' then
      for v_child in select * from jsonb_to_recordset(v_children) as x(tabla text, columna text, politica text) loop
        execute format('drop policy if exists %I on public.%I', v_child.politica, v_child.tabla);
      end loop;
    end if;
    for v_profile in select id from public.profiles order by id loop
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', v_profile, 'role', 'authenticated')::text, true);
      for v_child in select * from jsonb_to_recordset(v_children) as x(tabla text, columna text, politica text) loop
        set local role authenticated;
        execute format('select coalesce(jsonb_agg(t.ctid::text), ''[]''::jsonb) from public.%I t', v_child.tabla)
          into v_rows;
        reset role;
        if v_phase = 'with' then
          v_with := v_with || jsonb_build_object(v_profile::text || '/' || v_child.tabla, v_rows);
        else
          v_without := v_without || jsonb_build_object(v_profile::text || '/' || v_child.tabla, v_rows);
        end if;
      end loop;
    end loop;
    perform set_config('request.jwt.claims', '', true);
  end loop;

  for v_child in select * from jsonb_to_recordset(v_children) as x(tabla text, columna text, politica text) loop
    v_compared := false;
    v_live_hidden := false;
    v_trash_hidden := false;
    for v_profile in select id from public.profiles order by id loop
      v_rows := v_without->(v_profile::text || '/' || v_child.tabla);
      v_compared := v_compared or jsonb_array_length(v_rows) > 0;
      v_hidden := array(
        select jsonb_array_elements_text(v_rows)
        except
        select jsonb_array_elements_text(v_with->(v_profile::text || '/' || v_child.tabla)));
      if cardinality(v_hidden) > 0 then
        execute format(
          'select coalesce(bool_or(p.deleted_at is null), false), coalesce(bool_or(p.deleted_at is not null), false)
             from public.%I t join public.%I p on p.id = t.%I
            where t.ctid::text = any ($1)',
          v_child.tabla, v_parent->>v_child.tabla, v_child.columna)
          into v_l, v_t using v_hidden;
        v_live_hidden := v_live_hidden or v_l;
        v_trash_hidden := v_trash_hidden or v_t;
      end if;
    end loop;
    v_diff := v_diff || jsonb_build_object(v_child.tabla, jsonb_build_object(
      'compared', v_compared,
      'liveParentRowsHidden', v_live_hidden,
      'trashedParentRowsHidden', v_trash_hidden));
  end loop;

  -- ── Las RPC que escriben un hijo, como el owner ─────────────────────────
  -- Son DEFINER: las políticas (borradas arriba o no) no las tocan.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  foreach v_fn in array array['delete_vehicle_document', 'delete_vehicle_expense', 'set_payment_refund'] loop
    v_rows := '{}'::jsonb;
    foreach v_side in array array['live', 'trashed'] loop
      set local role authenticated;
      begin
        case v_fn
          when 'delete_vehicle_document' then
            perform public.delete_vehicle_document((v_doc->>v_side)::uuid);
          when 'delete_vehicle_expense' then
            perform public.delete_vehicle_expense((v_vehicle->>v_side)::uuid, (v_exp->>v_side)::uuid);
          when 'set_payment_refund' then
            perform public.set_payment_refund((v_pay->>v_side)::uuid, 'pending');
        end case;
        v_out := 'ok';
      exception when others then
        v_out := sqlerrm;
      end;
      reset role;
      v_rows := v_rows || jsonb_build_object(v_side, v_out);
    end loop;
    v_writers := v_writers || jsonb_build_object(v_fn, v_rows);
  end loop;
  perform set_config('request.jwt.claims', '', true);

  insert into _sonda_hijos (payload)
  values (jsonb_build_object(
    'before',        v_obs->'before',
    'after',         v_obs->'after',
    'differential',  v_diff,
    'rolesCompared', (select jsonb_agg(distinct p.role::text order by p.role::text) from public.profiles p),
    'cron',          v_cron,
    'writers',       v_writers));
end
$sonda$;

select payload::text from _sonda_hijos;

rollback;
`
}

interface RawCronPhase {
  withoutUser: boolean
  customsTaxDue: TrashCronRun
  shipmentEtaDue: TrashCronRun
}

interface RawChildrenProbe {
  before: Record<string, { live: boolean; trashed: boolean }>
  after: Record<string, { live: boolean; trashed: boolean }>
  differential: Record<string, TrashChildDifferential>
  rolesCompared: string[]
  cron: { before: RawCronPhase; after: RawCronPhase }
  writers: Record<TrashChildWriter, TrashWriterProbe>
}

function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const key of Object.keys(obj).sort()) {
    out[key] = obj[key] as T
  }
  return out
}

function cronProbe(
  raw: RawChildrenProbe['cron'],
  key: 'customsTaxDue' | 'shipmentEtaDue',
): TrashCronProbe {
  return {
    withoutUser: raw.before.withoutUser && raw.after.withoutUser,
    before: raw.before[key],
    after: raw.after[key],
  }
}

/** De la salida cruda del script a la forma del snapshot. */
export function parseTrashChildrenProbe(
  output: string,
): TrashChildrenProbeSnapshot {
  const raw = JSON.parse(output) as RawChildrenProbe

  const children: TrashChildrenProbeSnapshot['children'] = {}
  for (const table of Object.keys(raw.before)) {
    children[table] = {
      live: {
        before: raw.before[table]?.live ?? false,
        after: raw.after[table]?.live ?? false,
      },
      trashed: {
        before: raw.before[table]?.trashed ?? false,
        after: raw.after[table]?.trashed ?? false,
      },
    }
  }

  return {
    children: sortKeys(children),
    differential: sortKeys(raw.differential),
    rolesCompared: [...raw.rolesCompared].sort(),
    cron: {
      customsTaxDue: cronProbe(raw.cron, 'customsTaxDue'),
      shipmentEtaDue: cronProbe(raw.cron, 'shipmentEtaDue'),
    },
    writers: sortKeys(raw.writers),
  }
}
