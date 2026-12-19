-- =============================================================================
-- papelera-etapa0-medicion.sql — Etapa 0 de `docs/DECISIONES.md` › «Vehículos, catálogo y papelera»
-- =============================================================================
--
-- QUÉ ES
--   Medición de SOLO LECTURA en producción, sin ningún cambio de schema
--   todavía (la Etapa 0 del plan es "sin código"). No la corre Claude Code:
--   la corre el usuario, a mano, en el SQL editor de producción. El
--   resultado va a docs/DECISIONES.md ANTES de encarar la Etapa 3b (la que
--   saca a los hijos de un USA borrado de /finanzas, el dashboard y
--   logística — ver `docs/DECISIONES.md` › «Vehículos, catálogo y papelera») y ANTES de la
--   Etapa 6 (adopción del legado en un lote `legacy`).
--
--   NO ejecutar contra la base local y pegar el resultado acá: el legado que
--   importa es el de PRODUCCIÓN. La base local, a la fecha de
--   `docs/DECISIONES.md` › «Vehículos, catálogo y papelera», sólo tiene 4 vehículos USA de prueba con
--   `deleted_at` — no representa el volumen ni la composición real.
--
-- QUÉ MIDE
--   Por cada vehículo USA (`vehicles`) con `deleted_at IS NOT NULL`: sus
--   pagos, gastos, reservas, documentos, embarques, DUIs, intereses de lead,
--   historial de estados, seguimientos, reportes de sus cotizaciones,
--   vínculos con un lead y con oportunidades, ventas, cotizaciones
--   (desglosadas por `kind`/`status`), comprobantes (`quote_invoices`, vía
--   las cotizaciones ancladas a ese vehículo) y fichas de chat
--   (`chat_messages` de tipo `vehicle` sobre el vehículo, y de tipo `quote`
--   sobre sus cotizaciones).
--
--   Las once primeras columnas de hijo (pagos … transporte) son exactamente
--   los hijos con RESTRICTIVE propia de la papelera — `restrictiveTrashChildren()`
--   en `test/sql-parity/manifest.ts` (`TRASH_FOREIGN_KEYS`) es la lista única
--   de la que salen; `trash-measurement-script.sql-parity.test.ts` falla si
--   esta consulta deja de mencionar alguna. Es la lección del incidente del
--   2026-09-18 (docs/DECISIONES.md): esta medición sólo cubría seis de las
--   diez que había en ese momento, y las políticas de la etapa 3b abortaron en
--   producción por las cuatro que faltaban. `vehicle_transport` (A3 de
--   `docs/DECISIONES.md` › «Repuestos») sumó la décimo primera el 2026-10-01.
--
--   `vinculo_lead_activos` y `oportunidades_activas` son las nueve guardas de
--   la etapa 6 (`20260918150000_papelera_legado.sql`), no las once de la 3b:
--   la etapa 6 aborta si encuentra un `vehicle_leads` activo (`delete_vehicle`
--   viejo lo garantizaba — es una sorpresa real, no un caso esperado del
--   legado) y corta y anota si encuentra una `opportunities` viva (igual
--   que `trash_vehicles`). Segundo hallazgo del mismo incidente: el preflight
--   de producción del 2026-09-18 encontró una (el Kia Seltos, lote 53809166) —
--   docs/DECISIONES.md tiene el detalle.
--
-- QUÉ SE DECIDE CON EL RESULTADO
--   La Etapa 6 va a envolver cada uno de estos vehículos en un lote
--   `trash_batches` `kind = 'legacy'` y sumarle sus cotizaciones por la
--   regla de ancla. Antes de escribir esa migración hace falta saber,
--   con números reales, si ese legado es chico y sin sorpresas (unos pocos
--   vehículos, sin comprobantes emitidos, sin cotizaciones `final` con
--   estados raros) o si tiene casos que ameritan una revisión manual antes
--   de purgarlos a los 30 días de la adopción:
--     · Cotizaciones `final` con comprobante emitido (`quote_invoices`) son
--       exactamente el caso que el envío y la purga tratan aparte — si aparecen acá,
--       define cuántas y si conviene excluirlas del lote automático.
--     · Ventas (`sales`) asociadas confirman que el vehículo se vendió: no
--       cambia la política (la venta no viaja a la papelera), pero
--       dimensiona cuántos de estos "borrados" en realidad se vendieron.
--     · Fichas de chat confirman cuántas conversaciones van a quedar con una
--       ficha inerte («vehículo eliminado») una vez que la Etapa 3b/6 corra.
--   Ningún número de acá se inventa ni se supone: se pega tal cual el
--   resultado en docs/DECISIONES.md, con fecha, y desde ahí se decide.
--
-- CÓMO CORRERLO
--   Pegar en el SQL editor de producción (Supabase Studio) y ejecutar. Es
--   sólo `SELECT`: no escribe nada, no hace falta transacción ni ROLLBACK.
-- =============================================================================

with quotes_por_vehiculo as (
  select
    q.vehicle_id,
    jsonb_object_agg(q.kind || ':' || q.status, q.n order by q.kind || ':' || q.status) as cotizaciones_por_kind_status,
    sum(q.n) as cotizaciones_total
  from (
    select vehicle_id, kind, status, count(*) as n
    from public.quotes
    where vehicle_id is not null
    group by vehicle_id, kind, status
  ) q
  group by q.vehicle_id
),
comprobantes_por_vehiculo as (
  select
    qu.vehicle_id,
    count(qi.id) as comprobantes_total,
    count(qi.id) filter (where qi.voided_at is null) as comprobantes_vigentes
  from public.quotes qu
  join public.quote_invoices qi on qi.quote_id = qu.id
  where qu.vehicle_id is not null
  group by qu.vehicle_id
),
fichas_chat_por_vehiculo as (
  select vehicle_id, count(*) as n, count(*) filter (where not is_deleted) as n_activas
  from public.chat_messages
  where kind = 'vehicle' and vehicle_id is not null
  group by vehicle_id
),
fichas_chat_por_cotizacion as (
  select qu.vehicle_id, count(*) as n, count(*) filter (where not cm.is_deleted) as n_activas
  from public.quotes qu
  join public.chat_messages cm on cm.kind = 'quote' and cm.quote_id = qu.id
  where qu.vehicle_id is not null
  group by qu.vehicle_id
),
-- quote_reports cuelga de `quote_id`, no de `vehicle_id`: se llega por las
-- cotizaciones ancladas al vehículo, igual que comprobantes_por_vehiculo.
reportes_por_vehiculo as (
  select qu.vehicle_id, count(qr.id) as reportes_total
  from public.quotes qu
  join public.quote_reports qr on qr.quote_id = qu.id
  where qu.vehicle_id is not null
  group by qu.vehicle_id
)
select
  v.id as vehicle_id,
  v.lot,
  v.vin,
  v.name,
  v.deleted_at,
  v.deleted_by,
  coalesce((select count(*) from public.vehicle_payments p where p.vehicle_id = v.id), 0) as pagos_total,
  coalesce((select count(*) from public.vehicle_payments p where p.vehicle_id = v.id and p.deleted_at is null), 0) as pagos_activos,
  coalesce((select count(*) from public.vehicle_expenses e where e.vehicle_id = v.id), 0) as gastos_total,
  coalesce((select count(*) from public.vehicle_expenses e where e.vehicle_id = v.id and e.deleted_at is null), 0) as gastos_activos,
  coalesce((select count(*) from public.vehicle_reservations r where r.vehicle_id = v.id), 0) as reservas_total,
  coalesce((select count(*) from public.vehicle_reservations r where r.vehicle_id = v.id and r.status in ('pending', 'confirmed')), 0) as reservas_activas,
  coalesce((select count(*) from public.vehicle_documents d where d.vehicle_id = v.id), 0) as documentos_total,
  coalesce((select count(*) from public.vehicle_documents d where d.vehicle_id = v.id and d.deleted_at is null), 0) as documentos_activos,
  coalesce((select count(distinct sv.shipment_id) from public.shipment_vehicles sv where sv.vehicle_id = v.id), 0) as embarques_total,
  coalesce((select count(distinct sv.shipment_id) from public.shipment_vehicles sv where sv.vehicle_id = v.id and sv.removed_at is null), 0) as embarques_activos,
  coalesce((select count(*) from public.vehicle_transport t where t.vehicle_id = v.id), 0) as transporte_total,
  coalesce((select count(distinct cdv.declaration_id) from public.customs_declaration_vehicles cdv where cdv.vehicle_id = v.id), 0) as duis_total,
  coalesce((select count(distinct cdv.declaration_id) from public.customs_declaration_vehicles cdv where cdv.vehicle_id = v.id and cdv.removed_at is null), 0) as duis_activas,
  coalesce((select count(*) from public.vehicle_interests vi where vi.vehicle_id = v.id), 0) as intereses_total,
  coalesce((select count(*) from public.vehicle_interests vi where vi.vehicle_id = v.id and vi.is_active), 0) as intereses_activos,
  coalesce((select count(*) from public.vehicle_state_history h where h.vehicle_id = v.id), 0) as historial_total,
  -- public.vehicle_notes (S1, 20261008100000) nace DESPUÉS de esta medición: hasta que esa migración
  -- se aplique la tabla no existe en producción y nombrarla acá abortaría el script entero (la misma
  -- lección del 2026-09-18). Si se vuelve a medir con ella aplicada, descomentar la línea:
  --   coalesce((select count(*) from public.vehicle_notes n where n.vehicle_id = v.id), 0) as notas_total,
  -- public.vehicle_bodywork (paso 2 de chapería, 20261008120000) nace después de esta medición, por la
  -- misma razón que vehicle_notes: hasta que esa migración se aplique, nombrarla abortaría el script.
  -- Con ella aplicada, descomentar:
  --   coalesce((select count(*) from public.vehicle_bodywork b where b.vehicle_id = v.id), 0) as chaperia_total,
  coalesce((select count(*) from public.vehicle_follow_ups f where f.vehicle_id = v.id), 0) as seguimientos_total,
  coalesce((select count(*) from public.vehicle_follow_ups f where f.vehicle_id = v.id and f.deleted_at is null), 0) as seguimientos_activos,
  coalesce(rpv.reportes_total, 0) as reportes_total,
  coalesce((select count(*) from public.vehicle_leads vl where vl.vehicle_id = v.id), 0) as vinculo_lead_total,
  coalesce((select count(*) from public.vehicle_leads vl where vl.vehicle_id = v.id and vl.is_active), 0) as vinculo_lead_activos,
  coalesce((select count(*) from public.opportunities o where o.vehicle_id = v.id), 0) as oportunidades_total,
  coalesce((select count(*) from public.opportunities o where o.vehicle_id = v.id and o.deleted_at is null), 0) as oportunidades_activas,
  coalesce((select count(*) from public.sales s where s.vehicle_id = v.id), 0) as ventas_total,
  coalesce((select count(*) from public.sales s where s.vehicle_id = v.id and s.deleted_at is null), 0) as ventas_activas,
  coalesce(qpv.cotizaciones_total, 0) as cotizaciones_total,
  coalesce(qpv.cotizaciones_por_kind_status, '{}'::jsonb) as cotizaciones_por_kind_status,
  coalesce(cpv.comprobantes_total, 0) as comprobantes_total,
  coalesce(cpv.comprobantes_vigentes, 0) as comprobantes_vigentes,
  coalesce(fcv.n, 0) + coalesce(fcc.n, 0) as fichas_chat_total,
  coalesce(fcv.n_activas, 0) + coalesce(fcc.n_activas, 0) as fichas_chat_activas
from public.vehicles v
left join quotes_por_vehiculo qpv on qpv.vehicle_id = v.id
left join comprobantes_por_vehiculo cpv on cpv.vehicle_id = v.id
left join fichas_chat_por_vehiculo fcv on fcv.vehicle_id = v.id
left join fichas_chat_por_cotizacion fcc on fcc.vehicle_id = v.id
left join reportes_por_vehiculo rpv on rpv.vehicle_id = v.id
where v.deleted_at is not null
order by v.deleted_at asc;
