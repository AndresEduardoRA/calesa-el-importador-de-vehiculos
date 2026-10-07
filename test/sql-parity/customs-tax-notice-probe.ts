/**
 * Sonda de COMPORTAMIENTO del aviso de plazo de tributos (`notify_customs_tax_due`) y de lo que se
 * retiró junto con la política del 2026-09-23 (migración 20261005190000, docs/DECISIONES.md,
 * 2026-10-05). Hermana de `china-stale-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`, como `postgres` y sin sesión (así corre pg_cron), y al snapshot llegan
 * cuentas, textos y booleanos (fixtures de nombre fijo; nunca uuids ni marcas de tiempo).
 *
 * QUÉ FIJA
 *
 *   · QUÉ AVISA. Seis declaraciones con un vehículo vivo cada una (la «parcial», con dos): sin pagar y
 *     venciendo hoy, vencida hace cinco días, parcialmente pagada, pagada, con el plazo a treinta
 *     días y vencida hace cuarenta. Avisa la que vence dentro de la ventana de `app_settings` o
 *     venció hace menos de treinta días Y que `logistics_customs_tax_status()` no da por pagada;
 *     NO avisa la pagada (hasta 20261005190000 el cron no miraba el pago), la lejana ni la vencida
 *     hace mucho.
 *   · A QUIÉN (desde 20261005200000, H11). Una fila por destinatario: activos y no bloqueados con
 *     `logistics.customs.write` y `logistics.section.read` que VEN la DUI (`read.all`, o alguno de
 *     sus vehículos vivos a su alcance). Ya no «dueño y admin por rol». `recipients` es el oráculo
 *     escrito acá con joins (no con las funciones que usa el aviso): quienes tienen las tres claves
 *     —en el seed, dueño y admins—. Y dos roles adicionales de la sonda sobre dos asesores: uno con
 *     las dos claves (recibe el aviso de la DUI de su vehículo y no el de una ajena) y otro con
 *     `customs.write` sin la sección (no recibe nada: el aviso enlaza a una pantalla que no abre).
 *   · LA VENTANA DE 24 H. Correrlo de nuevo no duplica.
 *   · EL DESTINO. `ref_table = customs_declarations` y el texto; el test del front lo cruza con
 *     `isNotificationVisible` y `refHref` («inserta y se ve»).
 *   · LO RETIRADO. `notify_shipment_eta_due` ya no existe, ningún job de pg_cron la llama y el valor
 *     `shipment_eta_due` de `notification_type` SE CONSERVA (Postgres no quita un valor de un enum y
 *     las notificaciones viejas siguen ahí).
 *   · EL JOB Y LA ACL. `logistics-customs-tax-due` está programado; ni anon ni authenticated
 *     ejecutan la función (sólo service_role).
 */

export interface CustomsTaxNoticeProbeSnapshot {
  /** Cuántas cuentas reciben el aviso de cualquier DUI: activas, no bloqueadas, con
   *  `customs.write`, `section.read` y `read.all` (en el seed, dueño y admins). */
  recipients: number
  /** Los dos roles adicionales de la sonda (H11): avisos a cada asesor. */
  byKey: {
    /** Con customs.write + section.read, por la DUI de un vehículo que creó. */
    withSectionOwn: number
    /** El mismo, por una DUI de un vehículo ajeno. */
    withSectionForeign: number
    /** Con customs.write y sin section.read, por la DUI de un vehículo que creó. */
    withoutSectionOwn: number
  }
  /** Notificaciones `customs_tax_due` por declaración de la sonda, tras la primera corrida. */
  notified: Record<string, number>
  /** Lo mismo tras una segunda corrida inmediata (la ventana de 24 h). */
  afterSecondRun: Record<string, number>
  /** Los textos que ve quien recibe el aviso. */
  shape: {
    refTables: string[]
    types: string[]
    unpaidTitle: string | null
    overdueTitle: string | null
    todayTitle: string | null
  }
  retired: {
    /** `to_regprocedure('public.notify_shipment_eta_due()')` no es null. */
    shipmentEtaFunctionExists: boolean
    /** El valor `shipment_eta_due` sigue en el enum. */
    shipmentEtaEnumValueKept: boolean
    /** Algún job de pg_cron llama a `notify_shipment_eta_due`. */
    shipmentEtaJobScheduled: boolean
  }
  cron: {
    taxJobScheduled: boolean
    taxJobCommand: string | null
  }
  acl: { anon: boolean; authenticated: boolean; serviceRole: boolean }
}

export function customsTaxNoticeProbeSql(): string {
  return `
begin;

create temp table _sonda_tributos (payload jsonb) on commit drop;

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner     uuid;
  v_adv1      uuid;
  v_adv2      uuid;
  v_role_sec  uuid;
  v_role_nos  uuid;
  v_cat_tax   uuid;
  v_state     uuid;
  v_recipients integer;
  v_key       text;
  v_veh       uuid;
  v_decl      uuid;
  v_decls     jsonb := '{}'::jsonb;
  v_first     jsonb := '{}'::jsonb;
  v_second    jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked limit 1;
  select id into v_cat_tax from public.expense_categories where purpose_key = 'customs_taxes';
  -- Una fase donde se pueda armar la DUI: con la config de producción la inicial no deja.
  select id into v_state from public.vehicle_states
   where allows_customs_declaration order by is_final, sort_order limit 1;
  select id into v_adv1 from public.profiles where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_adv2 from public.profiles where role = 'advisor' and is_active and not is_blocked order by email offset 1 limit 1;
  if v_owner is null or v_cat_tax is null or v_state is null or v_adv1 is null or v_adv2 is null then
    raise exception 'La sonda del aviso de tributos necesita un owner, dos asesores activos, la categoría marcada «customs_taxes» y una fase inicial en el seed.';
  end if;
  -- El oráculo de «a quién», con joins y no con _user_has_permission: activos, no bloqueados y con
  -- las tres claves (las DUI de la sonda son de vehículos del dueño, así que sin read.all no se ven).
  select count(*) into v_recipients
    from public.profiles p
   where p.is_active and not p.is_blocked
     and (select count(distinct rp.permission_key)
            from public.user_roles ur
            join public.role_permissions rp on rp.role_id = ur.role_id
           where ur.user_id = p.id
             and rp.permission_key in ('logistics.customs.write', 'logistics.section.read', 'logistics.read.all')) = 3;

  -- Dos roles adicionales (H11), como los crearía el dueño en /configuracion/roles.
  insert into public.roles (key, name) values ('sonda_tributos_sec_' || v_tag, 'Sonda tributos con sección')
  returning id into v_role_sec;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_sec, 'logistics.customs.write'), (v_role_sec, 'logistics.section.read');
  insert into public.roles (key, name) values ('sonda_tributos_nos_' || v_tag, 'Sonda tributos sin sección')
  returning id into v_role_nos;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_nos, 'logistics.customs.write');
  insert into public.user_roles (user_id, role_id) values (v_adv1, v_role_sec), (v_adv2, v_role_nos);

  -- Una declaración por caso. El plazo se mide contra current_date (la ventana de app_settings es de
  -- dos días por defecto, y el aviso mira treinta días hacia atrás).
  foreach v_key in array array['unpaid', 'overdue', 'partial', 'paid', 'far', 'tooold', 'today'] loop
    insert into public.customs_declarations (dui_number, tax_due_date)
    values ('SONDATAX' || v_tag || v_key,
            case v_key
              when 'unpaid'  then current_date + 1
              when 'overdue' then current_date - 5
              when 'partial' then current_date
              when 'paid'    then current_date
              when 'far'     then current_date + 30
              when 'tooold'  then current_date - 40
              when 'today'   then current_date
            end)
    returning id into v_decl;
    v_decls := v_decls || jsonb_build_object(v_key, v_decl);

    -- El vehículo de «unpaid» lo creó el primer asesor y el de «overdue» el segundo: así cada rol
    -- adicional tiene una DUI a su alcance (el vehículo propio) y una ajena.
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDATAX' || v_tag || v_key, 'SondaTax ' || v_key, 'Sonda', 'Tax',
            case v_key when 'unpaid' then v_adv1 when 'overdue' then v_adv2 else v_owner end,
            v_owner, v_state)
    returning id into v_veh;
    insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl, v_veh);

    -- «paid» y la mitad de «partial» tienen su gasto de tributos.
    if v_key in ('paid', 'partial') then
      insert into public.vehicle_expenses (vehicle_id, expense_category_id, kind, currency, amount)
      values (v_veh, v_cat_tax, 'internal', 'usd', 1);
    end if;
    if v_key = 'partial' then
      insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
      values ('SONDATAX' || v_tag || 'partial2', 'SondaTax partial2', 'Sonda', 'Tax', v_owner, v_owner, v_state)
      returning id into v_veh;
      insert into public.customs_declaration_vehicles (declaration_id, vehicle_id) values (v_decl, v_veh);
    end if;
  end loop;

  -- Como desde pg_cron: rol postgres, sin jwt.
  perform set_config('request.jwt.claims', '', true);
  perform public.notify_customs_tax_due();
  select coalesce(jsonb_object_agg(k, (select count(*) from public.notifications n
                                        where n.type = 'customs_tax_due' and n.ref_id = (v_decls ->> k)::uuid)), '{}'::jsonb)
    into v_first
    from jsonb_object_keys(v_decls) k;

  perform public.notify_customs_tax_due();
  select coalesce(jsonb_object_agg(k, (select count(*) from public.notifications n
                                        where n.type = 'customs_tax_due' and n.ref_id = (v_decls ->> k)::uuid)), '{}'::jsonb)
    into v_second
    from jsonb_object_keys(v_decls) k;

  insert into _sonda_tributos (payload) values (jsonb_build_object(
    'recipients', v_recipients,
    'byKey', jsonb_build_object(
      'withSectionOwn', (select count(*) from public.notifications n
                          where n.type = 'customs_tax_due' and n.recipient_id = v_adv1
                            and n.ref_id = (v_decls ->> 'unpaid')::uuid),
      'withSectionForeign', (select count(*) from public.notifications n
                              where n.type = 'customs_tax_due' and n.recipient_id = v_adv1
                                and n.ref_id = (v_decls ->> 'overdue')::uuid),
      'withoutSectionOwn', (select count(*) from public.notifications n
                             where n.type = 'customs_tax_due' and n.recipient_id = v_adv2
                               and n.ref_id = (v_decls ->> 'overdue')::uuid)),
    'notified', v_first,
    'afterSecondRun', v_second,
    'shape', jsonb_build_object(
      'refTables', (select coalesce(jsonb_agg(distinct n.ref_table order by n.ref_table), '[]'::jsonb)
                      from public.notifications n
                     where n.type = 'customs_tax_due' and n.ref_id in (select (value #>> '{}')::uuid from jsonb_each(v_decls))),
      'types', (select coalesce(jsonb_agg(distinct n.type::text order by n.type::text), '[]'::jsonb)
                  from public.notifications n
                 where n.ref_id in (select (value #>> '{}')::uuid from jsonb_each(v_decls))),
      'unpaidTitle', (select n.title from public.notifications n where n.ref_id = (v_decls ->> 'unpaid')::uuid limit 1),
      'overdueTitle', (select n.title from public.notifications n where n.ref_id = (v_decls ->> 'overdue')::uuid limit 1),
      'todayTitle', (select n.title from public.notifications n where n.ref_id = (v_decls ->> 'today')::uuid limit 1)),
    'retired', jsonb_build_object(
      'shipmentEtaFunctionExists', to_regprocedure('public.notify_shipment_eta_due()') is not null,
      'shipmentEtaEnumValueKept', exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                                           where t.typname = 'notification_type' and e.enumlabel = 'shipment_eta_due'),
      'shipmentEtaJobScheduled', exists (select 1 from cron.job where command ilike '%notify_shipment_eta_due%')),
    'cron', jsonb_build_object(
      'taxJobScheduled', exists (select 1 from cron.job where jobname = 'logistics-customs-tax-due'),
      'taxJobCommand', (select command from cron.job where jobname = 'logistics-customs-tax-due')),
    'acl', jsonb_build_object(
      'anon', has_function_privilege('anon', 'public.notify_customs_tax_due()', 'execute'),
      'authenticated', has_function_privilege('authenticated', 'public.notify_customs_tax_due()', 'execute'),
      'serviceRole', has_function_privilege('service_role', 'public.notify_customs_tax_due()', 'execute'))));
end
$sonda$;

select payload::text from _sonda_tributos;

rollback;
`
}

export function parseCustomsTaxNoticeProbe(
  raw: string,
): CustomsTaxNoticeProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del aviso de plazo de tributos no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as CustomsTaxNoticeProbeSnapshot
}
