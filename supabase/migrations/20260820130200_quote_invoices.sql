-- =============================================================================
-- 20260820130200 — Factura emitida al cliente
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `quotes` ya tiene cuatro columnas con "invoice" en el nombre —`invoice_number`,
-- `invoice_url`, `invoice_amount_usd`, `invoice_date`— y NO son esto. Esas son
-- los datos de la factura que manda el PROVEEDOR (la subasta/exportador de USA),
-- tipeados a mano en el wizard para dejar registrado el costo de importación.
-- Son de una factura AJENA. Se quedan donde están y con el sentido que tienen.
--
-- Lo que falta es la otra punta: la factura que EMITE el negocio a su cliente
-- cuando la venta se cierra. Necesita numeración correlativa propia, receptor,
-- un PDF archivado y anulación — nada de lo cual entra en cuatro columnas de
-- texto.
--
-- POR QUÉ CUELGA DE `quotes` Y NO REVIVE `public.sales`
--
-- `public.sales` (:5879) existe, tiene la forma correcta (lead + vehículo +
-- asesor + precio + fecha) y NADIE escribe en ella. Tentador, pero no:
--
--   · SÍ SE LEE. `dashboard/queries/owner-committed.ts:98` y
--     `owner-margins.ts:120` la consultan. Empezar a escribirla cambiaría los
--     números del dashboard del dueño como efecto colateral de facturar, que es
--     lo último que se quiere de un cambio de facturación.
--   · Su `vehicle_id` apunta a `vehicles`, justo la tabla que NO sirve para una
--     venta del catálogo Oficina.
--   · La cotización final ya tiene todo lo que la factura necesita: el cliente
--     (`lead_id`), el vehículo (las tres FKs) y el monto (`computed_total_*`).
--     Colgarla de `sales` obligaría a duplicar ese vínculo y a mantener los dos
--     sincronizados.
--
-- El precedente directo es `quote_attachments`: entidad hija de `quotes`, con FK
-- y bucket privado.
--
-- POR QUÉ TABLA CONTADOR Y NO UNA SEQUENCE
--
-- Una `sequence` de Postgres es no-transaccional a propósito: si la transacción
-- que emite la factura hace rollback, el número se consume igual y queda un
-- HUECO en la numeración. En una secuencia de facturas un hueco es un problema
-- contable, no una curiosidad. Además una sequence no sabe de series.
-- `invoice_counters` + `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` es
-- atómico (toma el lock de la fila de la serie) y correlativo.
--
-- Idempotente: `IF NOT EXISTS` / `DROP ... IF EXISTS` antes de cada CREATE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. El contador por serie
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_counters (
  series      text PRIMARY KEY,
  last_number integer NOT NULL DEFAULT 0,
  updated_at  timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT invoice_counters_series_not_empty CHECK (btrim(series) <> ''),
  CONSTRAINT invoice_counters_last_number_chk  CHECK (last_number >= 0)
);

ALTER TABLE public.invoice_counters OWNER TO postgres;

COMMENT ON TABLE public.invoice_counters IS
  'Último número emitido por serie de facturación. Tabla y no sequence: una sequence deja huecos al hacer rollback, y en una numeración fiscal un hueco es un problema.';

-- El INSERT ... ON CONFLICT DO UPDATE es atómico: toma el lock de la fila de la
-- serie, así que dos emisiones simultáneas se serializan en vez de repetir
-- número. Devuelve el número ya asignado.
CREATE OR REPLACE FUNCTION public.next_invoice_number(p_series text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_number integer;
BEGIN
  INSERT INTO public.invoice_counters (series, last_number)
  VALUES (p_series, 1)
  ON CONFLICT (series) DO UPDATE
    SET last_number = public.invoice_counters.last_number + 1,
        updated_at  = now()
  RETURNING last_number INTO v_number;

  RETURN v_number;
END;
$$;

ALTER FUNCTION public.next_invoice_number(text) OWNER TO postgres;

COMMENT ON FUNCTION public.next_invoice_number(text) IS
  'Reserva y devuelve el siguiente número correlativo de una serie de facturación. Atómico vía ON CONFLICT DO UPDATE.';

REVOKE ALL ON FUNCTION public.next_invoice_number(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(text) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. La factura
-- -----------------------------------------------------------------------------
--
-- `quote_id ON DELETE RESTRICT` — y no CASCADE como `quote_attachments`: una
-- cotización con factura emitida NO se borra. Un adjunto es material de apoyo;
-- una factura emitida es un documento con número entregado al cliente.
--
-- ANULACIÓN EN VEZ DE BORRADO. `voided_at`/`voided_by`/`void_reason` en lugar de
-- un DELETE, por lo mismo que la numeración no tiene huecos: una factura
-- anulada sigue existiendo, con su número, marcada como anulada. Sin policy de
-- DELETE en absoluto.
--
-- Los datos del receptor se COPIAN (no se leen del lead por FK): el nombre y el
-- NIT con los que se facturó son parte del documento y no deben cambiar si
-- después se corrige la ficha del cliente. Es el mismo razonamiento del
-- `constants_snapshot` de las cotizaciones.
CREATE TABLE IF NOT EXISTS public.quote_invoices (
  id       uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE RESTRICT,

  -- Identificación del documento
  series    text    NOT NULL DEFAULT 'A',
  number    integer NOT NULL,
  issued_at date    NOT NULL DEFAULT CURRENT_DATE,

  -- Receptor, congelado al emitir
  customer_name   text NOT NULL,
  customer_tax_id text,

  -- Importes
  amount_usd    numeric(14,2) NOT NULL,
  amount_bob    numeric(14,2),
  exchange_rate numeric(10,4),

  notes text,

  -- PDF archivado en el bucket privado `quote-files`
  storage_path text,
  url          text,

  -- Anulación
  voided_at   timestamp with time zone,
  voided_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  void_reason text,

  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT quote_invoices_series_number_uniq UNIQUE (series, number),
  CONSTRAINT quote_invoices_series_not_empty   CHECK (btrim(series) <> ''),
  CONSTRAINT quote_invoices_customer_not_empty CHECK (btrim(customer_name) <> ''),
  CONSTRAINT quote_invoices_number_chk         CHECK (number > 0),
  CONSTRAINT quote_invoices_amounts_chk CHECK (
    amount_usd >= 0
    AND (amount_bob    IS NULL OR amount_bob    >= 0)
    AND (exchange_rate IS NULL OR exchange_rate >  0)
  ),
  -- Anular exige motivo y actor: una anulación sin por qué no sirve de nada.
  CONSTRAINT quote_invoices_void_chk CHECK (
    (voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
    OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND btrim(void_reason) <> '')
  )
);

ALTER TABLE public.quote_invoices OWNER TO postgres;

COMMENT ON TABLE public.quote_invoices IS
  'Factura EMITIDA por el negocio al cliente al cerrar una venta. Distinta de quotes.invoice_* , que son los datos de la factura del PROVEEDOR (costo de importación). Se anula, nunca se borra.';

COMMENT ON COLUMN public.quote_invoices.customer_name IS
  'Copiado del lead al emitir, no leído por FK: los datos con los que se facturó son parte del documento y no deben cambiar si después se corrige la ficha del cliente.';

CREATE INDEX IF NOT EXISTS idx_quote_invoices_quote
  ON public.quote_invoices (quote_id, issued_at DESC);


-- -----------------------------------------------------------------------------
-- 3. RLS
-- -----------------------------------------------------------------------------
--
-- Leer: cualquier autenticado, igual que `quotes` y `quote_attachments` — el PDF
-- en sí vive en un bucket privado y se sirve con URL firmada, que es donde está
-- el control real del archivo.
-- Emitir: advisor/admin/owner no bloqueado, con `created_by = auth.uid()`
-- (calco de "quote_attachments: subir autenticado").
-- Anular (UPDATE): sólo admin/owner.
-- Borrar: NADIE. No hay policy de DELETE.
ALTER TABLE public.quote_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quote_invoices: leer" ON public.quote_invoices;
CREATE POLICY "quote_invoices: leer"
  ON public.quote_invoices FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "quote_invoices: emitir" ON public.quote_invoices;
CREATE POLICY "quote_invoices: emitir"
  ON public.quote_invoices FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.get_my_role() = ANY (ARRAY[
      'advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role
    ])
    AND NOT COALESCE(
      (SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), false
    )
  );

DROP POLICY IF EXISTS "quote_invoices: anular admin/owner" ON public.quote_invoices;
CREATE POLICY "quote_invoices: anular admin/owner"
  ON public.quote_invoices FOR UPDATE TO authenticated
  USING (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
  WITH CHECK (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]));

REVOKE ALL ON TABLE public.quote_invoices  FROM anon;
REVOKE ALL ON TABLE public.invoice_counters FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.quote_invoices TO authenticated;
GRANT ALL ON TABLE public.quote_invoices   TO service_role;
GRANT ALL ON TABLE public.invoice_counters TO service_role;

-- `invoice_counters` no se toca directo desde la app: sólo por
-- `next_invoice_number()`, que es SECURITY DEFINER.
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoice_counters: nadie directo" ON public.invoice_counters;
CREATE POLICY "invoice_counters: nadie directo"
  ON public.invoice_counters FOR SELECT TO authenticated
  USING (false);

-- -----------------------------------------------------------------------------
-- 4. `delete_quote` aprende a explicarse
-- -----------------------------------------------------------------------------
--
-- Sin esto, borrar una cotización facturada devolvería el error crudo de
-- Postgres por violación de FK ("update or delete on table quotes violates
-- foreign key constraint..."), que llega tal cual al toast del usuario. Se
-- chequea antes y se lanza el mensaje en español.
--
-- Sólo se mira que NO esté anulada: una factura anulada ya no representa nada y
-- no tiene por qué inmovilizar la cotización para siempre. (El RESTRICT del FK
-- igual la protegería; por eso el server action de anulación es el que decide
-- si además la desvincula. Acá sólo se cuida el mensaje.)
CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.quote_invoices
    WHERE quote_id = p_quote_id AND voided_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización con factura emitida. Anulá la factura primero.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$$;

ALTER FUNCTION public.delete_quote(uuid) OWNER TO postgres;
