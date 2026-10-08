-- Paso 2 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §2.1,
-- §2.4): CHAPERÍA, PRIMERA MITAD — los datos, la tarjeta y los pagos marcados. docs/DECISIONES.md,
-- 2026-10-08.
--
-- Qué deja esta migración:
--   1. vehicle_bodywork (1:1 con vehicles, PK = vehicle_id): el presupuesto de chapería, su moneda
--      (USD | BOB), el chapista (una empresa de Contactos con la categoría «taller») y notas. Se lee
--      como vehicle_transport; NO tiene política de escritura: la única puerta es la RPC.
--   2. vehicle_payments.purpose ('vehicle' | 'bodywork', DEFAULT 'vehicle'). Los pagos que ya existen
--      quedan en 'vehicle' por el DEFAULT, sin UPDATE. Sólo cuentan para la chapería los marcados
--      'bodywork': no se busca la palabra en concept (texto libre).
--   3. La clave logistics.bodywork.write («Gestionar la chapería del vehículo»), sembrada a cada rol
--      que hoy tiene logistics.transport.write.
--   4. set_vehicle_bodywork (DEFINER, única puerta de escritura, PT409, auditada), la definición
--      única de «pagado» _vehicle_bodywork_truth (interna), el lector de la pantalla
--      vehicle_bodywork_status (DEFINER, montos sólo a quien lee esos pagos) y el selector de
--      talleres vehicle_bodywork_shop_options (DEFINER).
--
-- NO redefine change_vehicle_state, _vehicle_field_is_set ni el catálogo de datos, y no agrega el
-- umbral ni claves de requisito: eso es el paso 3. Finanzas no cambia (la chapería va incluida en el
-- precio de venta: un pago de chapería sigue sumando a la cobranza del vehículo).
--
-- ── «PAGADO» DEPENDE DEL TIPO DE CAMBIO DE LA APP ─────────────────────────────────────────────
-- Decisión del dueño (2026-10-08), que cambia el §2.1 del diseño («sin conversión»): el % pagado
-- CONVIERTE con el tipo de cambio de la app.
--   - Fuente: app_settings.quote_blue_dollar (el dólar PARALELO, Bs por USD), la tasa con la que hoy
--     se cotiza a USA (el modo «unified» de las cotizaciones la reutiliza). La lee _app_bob_per_usd()
--     de la fila única (id = 1); una tasa NULL o <= 0 es «no legible» (el código ya trata una tasa
--     paralela en 0 como «nunca se registró»).
--   - La fuente es FIJA: no lee quote_exchange_mode_*. Que alguien cambie el modo del cotizador no
--     mueve el % de ningún vehículo.
--   - Por pago: si trae la columna de la moneda del presupuesto, se usa esa tal cual, sin convertir
--     (con las dos columnas, gana la de la moneda del presupuesto). Si sólo trae la otra, se convierte:
--     presupuesto USD y pago sólo en BOB → amount_bob / tasa; presupuesto BOB y pago sólo en USD →
--     amount_usd * tasa. Sin tasa legible, ese pago NO cuenta (lado seguro) y la pantalla dice cuántos.
--   - Efecto: cambiar quote_blue_dollar mueve el % SÓLO de los pagos cruzados de moneda, sin que nadie
--     pague. Los pagos en la moneda del presupuesto no se mueven.
--   - Finanzas sigue SIN convertir los pagos sólo-BOB (month-payments-card.tsx, payment-buckets.ts:
--     «la fila no guarda el tipo de cambio»). La chapería es el primer lugar que convierte un pago con
--     la tasa del día: son dos criterios distintos, a propósito.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano. Lista los pagos vivos
-- cuyo concepto o nota parece de chapería, para que el dueño los marque a mano después (la migración
-- los deja en 'vehicle': no adivina por el texto). Producción tenía 2 pagos el 2026-10-08.
--
--   SELECT p.id, p.vehicle_id, p.concept, p.note, p.amount_usd, p.amount_bob, p.is_confirmed,
--          p.refund_status, p.payment_date
--     FROM public.vehicle_payments p
--    WHERE p.deleted_at IS NULL
--      AND (p.concept ~* 'chap[eé]r|chapist|carrocer|pintur|lata'
--           OR coalesce(p.note, '') ~* 'chap[eé]r|chapist|carrocer|pintur|lata')
--    ORDER BY p.payment_date;
--
-- Tabla, políticas y clave nuevas: rbac-smoke --check cambia (docs/rbac/README.md, 2026-10-08).

BEGIN;

-- ── 1. vehicle_bodywork ─────────────────────────────────────────────────────────────────────
CREATE TABLE public.vehicle_bodywork (
    vehicle_id uuid NOT NULL,
    budget_amount numeric(12,2),
    budget_currency text DEFAULT 'USD'::text NOT NULL,
    shop_company_id uuid,
    notes text,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicle_bodywork_pkey PRIMARY KEY (vehicle_id),
    CONSTRAINT vehicle_bodywork_budget_amount_chk CHECK ((budget_amount >= (0)::numeric)),
    CONSTRAINT vehicle_bodywork_budget_currency_chk CHECK ((budget_currency = ANY (ARRAY['USD'::text, 'BOB'::text]))),
    CONSTRAINT vehicle_bodywork_notes_chk CHECK ((char_length(notes) <= 2000)),
    CONSTRAINT vehicle_bodywork_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE,
    CONSTRAINT vehicle_bodywork_shop_company_id_fkey FOREIGN KEY (shop_company_id) REFERENCES public.contact_companies(id) ON DELETE SET NULL,
    CONSTRAINT vehicle_bodywork_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.vehicle_bodywork OWNER TO postgres;

COMMENT ON TABLE public.vehicle_bodywork IS 'La chapería de un vehículo USA (docs/DECISIONES.md, 2026-10-08; diseño §2.1): presupuesto, su moneda y el chapista. 1:1 con vehicles; la fila nace con la primera edición (sin fila = «sin presupuesto»). Se escribe SÓLO por set_vehicle_bodywork (DEFINER, logistics.bodywork.write, PT409, auditada): authenticated tiene SELECT y nada más. Lectura: como vehicle_transport (logistics.read.all o can_access_vehicle_logistics). Hija de vehicles: la esconde la RESTRICTIVE «vehicle_bodywork: vehículo fuera de la papelera» y la purga la borra por CASCADE. El % pagado NO vive acá: lo calcula _vehicle_bodywork_truth sobre vehicle_payments.purpose = ''bodywork''.';
COMMENT ON COLUMN public.vehicle_bodywork.budget_amount IS 'Presupuesto de chapería en budget_currency. NULL = sin presupuesto cargado; 0 = el vehículo no lleva chapería.';
COMMENT ON COLUMN public.vehicle_bodywork.budget_currency IS 'Moneda del presupuesto, en MAYÚSCULA como part_items.price_currency y part_project_payments.currency (vehicle_expenses.currency usa minúscula; no se unifica). Define qué columna de cada pago se usa sin convertir.';
COMMENT ON COLUMN public.vehicle_bodywork.shop_company_id IS 'El chapista: una empresa de Contactos con una categoría purpose_key = ''taller'' (lo valida set_vehicle_bodywork, 22023). Su nombre y su teléfono se LEEN de contact_companies (vehicle_bodywork_status), no se copian. ON DELETE SET NULL: borrar el taller en Contactos vacía el chapista sin error.';

CREATE INDEX vehicle_bodywork_shop_company_id_idx ON public.vehicle_bodywork USING btree (shop_company_id);

CREATE TRIGGER trg_vehicle_bodywork_upd BEFORE UPDATE ON public.vehicle_bodywork FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.vehicle_bodywork ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_bodywork: leer" ON public.vehicle_bodywork FOR SELECT TO authenticated
  USING ((( SELECT public.has_permission('logistics.read.all'::text) AS has_permission) OR public.can_access_vehicle_logistics(vehicle_id)));

-- Papelera (docs/papelera-vehiculos.md §2.2): la RESTRICTIVE de padre, igual a la de vehicle_transport.
CREATE POLICY "vehicle_bodywork: vehículo fuera de la papelera" ON public.vehicle_bodywork AS RESTRICTIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM public.vehicles v
  WHERE ((v.id = vehicle_bodywork.vehicle_id) AND (v.deleted_at IS NULL)))));

REVOKE ALL ON TABLE public.vehicle_bodywork FROM PUBLIC;
REVOKE ALL ON TABLE public.vehicle_bodywork FROM anon;
REVOKE ALL ON TABLE public.vehicle_bodywork FROM authenticated;
GRANT ALL ON TABLE public.vehicle_bodywork TO service_role;
-- Escribir: sólo set_vehicle_bodywork.
GRANT SELECT ON TABLE public.vehicle_bodywork TO authenticated;

-- ── 2. vehicle_payments.purpose ─────────────────────────────────────────────────────────────
-- DEFAULT constante: en PG ≥ 11 es un cambio de catálogo, sin reescribir la tabla. Los pagos que ya
-- existen quedan en 'vehicle' sin un UPDATE.
ALTER TABLE public.vehicle_payments
    ADD COLUMN purpose text DEFAULT 'vehicle'::text NOT NULL;

ALTER TABLE public.vehicle_payments
    ADD CONSTRAINT vehicle_payments_purpose_chk CHECK ((purpose = ANY (ARRAY['vehicle'::text, 'bodywork'::text])));

COMMENT ON COLUMN public.vehicle_payments.purpose IS 'Para qué es el pago: ''vehicle'' (el vehículo: reserva, cuotas…) o ''bodywork'' (la chapería). Sólo los ''bodywork'' cuentan para el % pagado de la chapería (_vehicle_bodywork_truth); no se mira concept. Los dos siguen sumando a la cobranza de Finanzas (la chapería va incluida en el precio de venta). Lo marca quien escribe pagos (hoy, el dueño por RLS de rol), en el alta o después.';

CREATE INDEX vehicle_payments_bodywork_idx ON public.vehicle_payments USING btree (vehicle_id) WHERE (purpose = 'bodywork'::text);

-- ── 3. La clave logistics.bodywork.write ────────────────────────────────────────────────────
INSERT INTO public.permissions (key, module, resource, action, name, description, enforced_at, sort_order) VALUES
  ('logistics.bodywork.write', 'logistics', 'bodywork', 'write', 'Gestionar la chapería del vehículo', 'Cargar y editar el presupuesto de chapería de un vehículo USA, su moneda, el chapista (un taller de Contactos) y las notas. No registra pagos: los pagos del cliente, también los de chapería, siguen siendo del dueño.', 'fn:set_vehicle_bodywork, fn:vehicle_bodywork_shop_options', 36);

-- La concesión: a cada rol que hoy tiene logistics.transport.write (en el seed y en producción, dueño
-- y admin), por INSERT … SELECT y no por roles.key, para no asumir qué roles existen. El guardián del
-- RBAC se deshabilita sólo para este INSERT, como en 20260912110000 (test/sql-parity/historial-
-- migraciones/): el runner de migraciones de la CLI no le deja ver el GUC de bootstrap al CONSTRAINT
-- TRIGGER diferido y el INSERT se rechazaría con «ningún administrador de permisos» aunque no toca
-- ninguna clave rbac.*. Es seguro: sólo AGREGA una clave, nunca quita ninguna.
ALTER TABLE public.role_permissions
  DISABLE TRIGGER rbac_guard_permission_admin_role_permissions;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT rp.role_id, 'logistics.bodywork.write'
  FROM public.role_permissions rp
 WHERE rp.permission_key = 'logistics.transport.write'
ON CONFLICT (role_id, permission_key) DO NOTHING;

ALTER TABLE public.role_permissions
  ENABLE TRIGGER rbac_guard_permission_admin_role_permissions;

-- ── 4. El tipo de cambio de la app ──────────────────────────────────────────────────────────
CREATE FUNCTION public._app_bob_per_usd() RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select case when s.quote_blue_dollar > 0 then s.quote_blue_dollar end
    from public.app_settings s
   where s.id = 1;
$$;

ALTER FUNCTION public._app_bob_per_usd() OWNER TO postgres;

COMMENT ON FUNCTION public._app_bob_per_usd() IS 'El tipo de cambio de la app para convertir PAGOS de chapería: app_settings.quote_blue_dollar (dólar paralelo, Bs por USD) de la fila única. NULL si es NULL o <= 0 («no legible»: el pago que necesitaba convertirse no cuenta). Fuente FIJA: no sigue quote_exchange_mode_* (cambiar el modo del cotizador no mueve ningún %). Decisión del dueño, docs/DECISIONES.md 2026-10-08. Interna: la llaman las DEFINER de la chapería.';

REVOKE ALL ON FUNCTION public._app_bob_per_usd() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._app_bob_per_usd() FROM anon;
REVOKE ALL ON FUNCTION public._app_bob_per_usd() FROM authenticated;
GRANT ALL ON FUNCTION public._app_bob_per_usd() TO service_role;

-- ── 5. La definición única de «pagado» ──────────────────────────────────────────────────────
CREATE FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid)
RETURNS TABLE(
    budget_amount numeric,
    budget_currency text,
    paid_amount numeric,
    paid_pct numeric,
    bob_per_usd numeric,
    converted_count integer,
    converted_source_amount numeric,
    unconverted_count integer,
    unconverted_source_amount numeric,
    payer_lead_ids uuid[]
)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
declare
  v_b   public.vehicle_bodywork;
  v_pay record;
begin
  bob_per_usd               := public._app_bob_per_usd();
  converted_count           := 0;
  converted_source_amount   := 0;
  unconverted_count         := 0;
  unconverted_source_amount := 0;
  payer_lead_ids            := '{}'::uuid[];

  select * into v_b from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id;
  if not found then
    return next;  -- sin fila: sin presupuesto ni moneda, nada que medir (una fila, contadores en 0)
    return;
  end if;

  budget_amount   := v_b.budget_amount;
  budget_currency := v_b.budget_currency;
  paid_amount     := 0;

  -- Cuentan: marcados chapería, confirmados, sin ninguna devolución y vivos. Una reserva o una cuota
  -- del mismo vehículo (purpose = 'vehicle') no suman; la reserva perdedora de confirm_reservation
  -- nace con refund_status = 'pending' y tampoco.
  for v_pay in
    select p.lead_id, p.amount_usd, p.amount_bob
      from public.vehicle_payments p
     where p.vehicle_id = p_vehicle_id
       and p.purpose = 'bodywork'
       and p.is_confirmed
       and p.refund_status = 'none'
       and p.deleted_at is null
  loop
    if not (v_pay.lead_id = any (payer_lead_ids)) then
      payer_lead_ids := payer_lead_ids || v_pay.lead_id;
    end if;

    if budget_currency = 'USD' then
      if v_pay.amount_usd is not null then
        paid_amount := paid_amount + v_pay.amount_usd;           -- su columna: tal cual
      elsif bob_per_usd is not null then
        paid_amount := paid_amount + v_pay.amount_bob / bob_per_usd;
        converted_count := converted_count + 1;
        converted_source_amount := converted_source_amount + v_pay.amount_bob;
      else
        unconverted_count := unconverted_count + 1;              -- sin tasa: no cuenta
        unconverted_source_amount := unconverted_source_amount + v_pay.amount_bob;
      end if;
    else
      if v_pay.amount_bob is not null then
        paid_amount := paid_amount + v_pay.amount_bob;
      elsif bob_per_usd is not null then
        paid_amount := paid_amount + v_pay.amount_usd * bob_per_usd;
        converted_count := converted_count + 1;
        converted_source_amount := converted_source_amount + v_pay.amount_usd;
      else
        unconverted_count := unconverted_count + 1;
        unconverted_source_amount := unconverted_source_amount + v_pay.amount_usd;
      end if;
    end if;
  end loop;

  -- Sin presupuesto (NULL) o sin chapería (0): no hay % que medir.
  if budget_amount > 0 then
    paid_pct := paid_amount * 100 / budget_amount;
  end if;
  return next;
end;
$$;

ALTER FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) IS 'LA definición de «pagado» de la chapería (docs/DECISIONES.md 2026-10-08). La usan la pantalla (vehicle_bodywork_status) y, desde el paso 3, el requisito. Cuentan los vehicle_payments con purpose = ''bodywork'', is_confirmed, refund_status = ''none'' y deleted_at IS NULL. Por pago: la columna de la moneda del presupuesto tal cual; si no la trae, la otra convertida con _app_bob_per_usd() (BOB→USD divide, USD→BOB multiplica); sin tasa legible no cuenta (unconverted_*). paid_pct sin redondeo, NULL con presupuesto NULL o 0. Siempre una fila; sin fila de chapería: todo NULL salvo los contadores en 0. payer_lead_ids: los leads de los pagos que entran (para decidir quién ve los montos). SECURITY INVOKER e interna: sin EXECUTE para authenticated; la llaman DEFINER que ya verificaron el acceso.';

REVOKE ALL ON FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_bodywork_truth(p_vehicle_id uuid) TO service_role;

-- ── 6. La única puerta de escritura ─────────────────────────────────────────────────────────
-- Los argumentos anulables llevan DEFAULT NULL para que la action los omita en vez de castear un null
-- (todos menos el vehículo: un DEFAULT obliga a los que siguen). Es un reemplazo COMPLETO de la fila:
-- omitir uno lo deja en NULL, y omitir la moneda da 22023. p_expected_updated_at omitido = «espero
-- que no haya fila».
CREATE FUNCTION public.set_vehicle_bodywork(
    p_vehicle_id uuid,
    p_budget_amount numeric DEFAULT NULL::numeric,
    p_budget_currency text DEFAULT NULL::text,
    p_shop_company_id uuid DEFAULT NULL::uuid,
    p_notes text DEFAULT NULL::text,
    p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_row      public.vehicle_bodywork;
  v_found    boolean;
  v_notes    text := nullif(btrim(coalesce(p_notes, '')), '');
  v_currency text := p_budget_currency;
  v_old_shop text;
  v_new_shop text;
  v_inserted integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.bodywork.write') then
    raise exception 'No tenés permiso para editar la chapería del vehículo.'
      using errcode = '42501';
  end if;

  -- El vehículo: vivo y al alcance de quien edita. Un vehículo en la papelera, inexistente o ajeno da
  -- el mismo mensaje: la RPC no confirma que exista.
  if not exists (select 1 from public.vehicles v where v.id = p_vehicle_id and v.deleted_at is null)
     or not public.can_access_vehicle_logistics(p_vehicle_id) then
    raise exception 'No podés editar la chapería de este vehículo: no existe, está en la papelera o no ves su logística.'
      using errcode = '42501';
  end if;

  if v_currency is null or v_currency not in ('USD', 'BOB') then
    raise exception 'La moneda del presupuesto tiene que ser USD o BOB.'
      using errcode = '22023';
  end if;
  if p_budget_amount is not null and (p_budget_amount < 0 or p_budget_amount >= 10000000000) then
    raise exception 'El presupuesto tiene que ser un monto entre 0 y 9.999.999.999,99 (0 = no lleva chapería).'
      using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Las notas de la chapería tienen como máximo 2000 caracteres.'
      using errcode = '22023';
  end if;

  select * into v_row from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id for update;
  v_found := found;

  -- Sin fila se espera NULL: dos pestañas que cargan la chapería por primera vez no se pisan.
  if (case when v_found then v_row.updated_at end) is distinct from p_expected_updated_at then
    raise exception 'La chapería de este vehículo cambió en otra pestaña o por otra persona mientras la editabas. Recargá la pantalla para ver cómo quedó.'
      using errcode = 'PT409';
  end if;

  -- El chapista: una empresa con una categoría «taller». Sólo se valida cuando cambia, para no frenar
  -- otra edición si el taller ya guardado dejó de estar marcado.
  if p_shop_company_id is not null
     and p_shop_company_id is distinct from (case when v_found then v_row.shop_company_id end)
     and not exists (
       select 1
         from public.contact_company_categories ccc
         join public.contact_categories cc on cc.id = ccc.category_id
        where ccc.company_id = p_shop_company_id
          and cc.purpose_key = 'taller'
     ) then
    raise exception 'La empresa elegida no es un taller: en Contactos tiene que tener una categoría marcada como «Talleres».'
      using errcode = '22023';
  end if;

  if v_found
     and v_row.budget_amount is not distinct from p_budget_amount
     and v_row.budget_currency = v_currency
     and v_row.shop_company_id is not distinct from p_shop_company_id
     and v_row.notes is not distinct from v_notes then
    return;  -- idempotente: nada cambia, nada se escribe ni se audita
  end if;

  if v_found then
    update public.vehicle_bodywork b
       set budget_amount   = p_budget_amount,
           budget_currency = v_currency,
           shop_company_id = p_shop_company_id,
           notes           = v_notes,
           updated_by      = auth.uid(),
           updated_at      = now()
     where b.vehicle_id = p_vehicle_id;
  else
    insert into public.vehicle_bodywork
      (vehicle_id, budget_amount, budget_currency, shop_company_id, notes, updated_by, updated_at)
    values
      (p_vehicle_id, p_budget_amount, v_currency, p_shop_company_id, v_notes, auth.uid(), now())
    on conflict (vehicle_id) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 0 then
      -- Otra pestaña creó la fila entre la lectura y el INSERT.
      raise exception 'La chapería de este vehículo cambió en otra pestaña o por otra persona mientras la editabas. Recargá la pantalla para ver cómo quedó.'
        using errcode = 'PT409';
    end if;
  end if;

  -- Por NOMBRE además del id: se lee años después y un nombre dice más que un uuid.
  select c.name into v_old_shop from public.contact_companies c
   where c.id = (case when v_found then v_row.shop_company_id end);
  select c.name into v_new_shop from public.contact_companies c where c.id = p_shop_company_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('vehicle_updated', auth.uid(), 'vehicle_bodywork', p_vehicle_id,
          case when v_found then jsonb_build_object(
            'budget_amount', v_row.budget_amount,
            'budget_currency', v_row.budget_currency,
            'shop_company_id', v_row.shop_company_id,
            'shop_name', v_old_shop,
            'notes', v_row.notes) end,
          jsonb_build_object(
            'budget_amount', p_budget_amount,
            'budget_currency', v_currency,
            'shop_company_id', p_shop_company_id,
            'shop_name', v_new_shop,
            'notes', v_notes));
end;
$$;

ALTER FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) OWNER TO postgres;

COMMENT ON FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) IS 'Única puerta de escritura de vehicle_bodywork (docs/DECISIONES.md 2026-10-08). 42501 sin logistics.bodywork.write, o con el vehículo inexistente, en la papelera o fuera de can_access_vehicle_logistics (mismo mensaje). 22023: moneda que no es USD/BOB, monto negativo o fuera de numeric(12,2), notas de más de 2000, o un chapista nuevo sin una categoría purpose_key = ''taller''. PT409 si p_expected_updated_at no coincide con updated_at (sin fila se espera NULL: dos primeras cargas simultáneas no se pisan). Sin cambio no escribe ni audita; con cambio crea o actualiza la fila y audita vehicle_updated con target_table = ''vehicle_bodywork'' y los valores de antes y de después (con el nombre del taller). Notas vacías se guardan NULL.';

REVOKE ALL ON FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) FROM anon;
GRANT ALL ON FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_vehicle_bodywork(p_vehicle_id uuid, p_budget_amount numeric, p_budget_currency text, p_shop_company_id uuid, p_notes text, p_expected_updated_at timestamp with time zone) TO service_role;

-- ── 7. El lector de la pantalla ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[])
RETURNS TABLE(
    vehicle_id uuid,
    has_row boolean,
    budget_amount numeric,
    budget_currency text,
    shop_company_id uuid,
    shop_name text,
    shop_phone text,
    notes text,
    updated_at timestamp with time zone,
    workshop_arrived_at date,
    can_read_amounts boolean,
    paid_amount numeric,
    paid_pct numeric,
    bob_per_usd numeric,
    converted_count integer,
    converted_source_amount numeric,
    unconverted_count integer,
    unconverted_source_amount numeric,
    meets_threshold boolean
)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  return query
    with vis as (
      select v.id, v.current_lead_id
        from public.vehicles v
       where v.id = any (coalesce(p_vehicle_ids, array[]::uuid[]))
         and v.deleted_at is null
         and (public.has_permission('logistics.read.all') or public.can_access_vehicle_logistics(v.id))
    )
    select vis.id,
           b.vehicle_id is not null,
           b.budget_amount,
           b.budget_currency,
           b.shop_company_id,
           c.name,
           nullif(btrim(c.phone), ''),
           b.notes,
           b.updated_at,
           vt.workshop_arrived_at,
           a.ok,
           case when a.ok then round(t.paid_amount, 2) end,
           case when a.ok then round(t.paid_pct, 2) end,
           t.bob_per_usd,
           case when a.ok then t.converted_count end,
           case when a.ok then round(t.converted_source_amount, 2) end,
           case when a.ok then t.unconverted_count end,
           case when a.ok then round(t.unconverted_source_amount, 2) end,
           -- El umbral llega en el paso 3: hasta entonces nadie «cumple» ni «no cumple».
           null::boolean
      from vis
      left join public.vehicle_bodywork b on b.vehicle_id = vis.id
      left join public.contact_companies c on c.id = b.shop_company_id
      left join public.vehicle_transport vt on vt.vehicle_id = vis.id
     cross join lateral public._vehicle_bodywork_truth(vis.id) t
     -- Los montos, sólo a quien hoy lee esos pagos (la política de lectura de los pagos del cliente):
     -- admin y dueño, o quien ve el lead actual del vehículo Y el lead de cada pago que entra en la suma.
     cross join lateral (
       select coalesce(
                public.get_my_role() in ('admin'::public.user_role, 'owner'::public.user_role)
                or (vis.current_lead_id is not null
                    and public.can_access_lead(vis.current_lead_id)
                    and not exists (select 1 from unnest(t.payer_lead_ids) l(lead_id)
                                     where not public.can_access_lead(l.lead_id))),
                false) as ok
     ) a
     order by vis.id;
end;
$$;

ALTER FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) IS 'La tarjeta «Chapería» (docs/DECISIONES.md 2026-10-08): una fila por vehículo pedido, vivo y al alcance (logistics.read.all o can_access_vehicle_logistics); los demás no aparecen. Presupuesto, moneda, notas y updated_at (para PT409) de vehicle_bodywork (has_row = false sin fila); el chapista con nombre y teléfono LEÍDOS de contact_companies (que un asesor no lee directo); la llegada al chapista de vehicle_transport. Los montos (pagado, %, conversiones y pagos sin tasa) salen de _vehicle_bodywork_truth y SÓLO a quien hoy lee esos pagos: admin, dueño, o quien ve el lead actual del vehículo y el de cada pago que entra (can_read_amounts); a los demás, NULL. bob_per_usd es el de app_settings (lo lee cualquier autenticado). meets_threshold es NULL hasta que exista el umbral (paso 3). DEFINER: filtra vehicles.deleted_at explícito.';

REVOKE ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_bodywork_status(p_vehicle_ids uuid[]) TO service_role;

-- ── 8. El selector de talleres ──────────────────────────────────────────────────────────────
CREATE FUNCTION public.vehicle_bodywork_shop_options()
RETURNS TABLE(id uuid, name text, phone text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.bodywork.write') then
    raise exception 'No tenés permiso para editar la chapería del vehículo.'
      using errcode = '42501';
  end if;

  return query
    select c.id, c.name, nullif(btrim(c.phone), '')
      from public.contact_companies c
     where c.visibility = 'shared'
       and exists (
         select 1
           from public.contact_company_categories ccc
           join public.contact_categories cc on cc.id = ccc.category_id
          where ccc.company_id = c.id
            and cc.purpose_key = 'taller'
       )
     order by c.name, c.id;
end;
$$;

ALTER FUNCTION public.vehicle_bodywork_shop_options() OWNER TO postgres;

COMMENT ON FUNCTION public.vehicle_bodywork_shop_options() IS 'Los talleres para el selector de chapista (docs/DECISIONES.md 2026-10-08): empresas COMPARTIDAS de Contactos con una categoría purpose_key = ''taller'', con su teléfono (NULL si vacío). Sólo con logistics.bodywork.write (42501): contact_companies la leen admin y dueño, y esto la abre sólo a quien edita la chapería. El mismo predicado de taller que valida set_vehicle_bodywork.';

REVOKE ALL ON FUNCTION public.vehicle_bodywork_shop_options() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_bodywork_shop_options() FROM anon;
GRANT ALL ON FUNCTION public.vehicle_bodywork_shop_options() TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_bodywork_shop_options() TO service_role;

COMMIT;
