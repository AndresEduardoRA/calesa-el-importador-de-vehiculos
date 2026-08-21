-- =============================================================================
-- 20260820140000 — Datos del emisor + qué es (y qué no es) `quote_invoices`
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `quote_invoices` (20260820130200) ya guarda al RECEPTOR de cada comprobante
-- —nombre y NIT copiados al emitir— pero el EMISOR no está en ninguna parte.
-- `app_settings` tiene 41 columnas y todas son constantes de cotización: ni
-- razón social, ni NIT, ni dirección, ni teléfono. Un comprobante sin emisor no
-- se puede imprimir, así que la UI de la Fase 6 no tiene de dónde sacarlos.
--
-- POR QUÉ EN `app_settings` Y NO EN UNA CONSTANTE DEL CÓDIGO
--
-- Son datos que cambian sin que cambie el software: una mudanza, un cambio de
-- NIT o de teléfono. Meterlos en un `lib/company.ts` obligaría a un deploy para
-- corregir una dirección. `app_settings` ya es la fila única de configuración
-- global (`id = 1`), ya tiene la policy "owner editar", y la UI de
-- `/configuracion` ya sabe editarla — reutiliza todo eso.
--
-- TODAS NULLABLE, a propósito. Un negocio a medio configurar no debe romper
-- nada: el comprobante se imprime con lo que haya y la app sigue funcionando.
-- No se les pone DEFAULT con datos inventados, que sería peor que vacío: un NIT
-- de ejemplo impreso en un documento real es un error caro.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Datos del emisor
-- -----------------------------------------------------------------------------
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS company_legal_name text,
  ADD COLUMN IF NOT EXISTS company_tax_id     text,
  ADD COLUMN IF NOT EXISTS company_address    text,
  ADD COLUMN IF NOT EXISTS company_phone      text;

COMMENT ON COLUMN public.app_settings.company_legal_name IS
  'Razón social del negocio, para la cabecera de los comprobantes de venta.';

COMMENT ON COLUMN public.app_settings.company_tax_id IS
  'NIT del negocio. Es el del EMISOR; el del cliente se copia en quote_invoices.customer_tax_id al emitir.';

COMMENT ON COLUMN public.app_settings.company_address IS
  'Dirección que se imprime en el comprobante.';

COMMENT ON COLUMN public.app_settings.company_phone IS
  'Teléfono de contacto que se imprime en el comprobante.';

-- -----------------------------------------------------------------------------
-- 2. Qué es `quote_invoices` — y qué NO es
-- -----------------------------------------------------------------------------
--
-- Esto no es cosmético. En Bolivia el documento tributario lo numera el SIN
-- (Servicio de Impuestos Nacionales): exige CUF, código de control, QR normado
-- y un certificado digital, y la numeración la asigna ELLOS. `invoice_counters`
-- + `next_invoice_number()` son una numeración PROPIA del negocio y no sirven
-- para eso.
--
-- Lo que esta tabla guarda es un COMPROBANTE DE VENTA interno: deja constancia
-- de qué se vendió, a quién y por cuánto. Convive con la factura fiscal, que se
-- emite por el sistema del SIN, aparte.
--
-- Por eso la UI y el PDF dicen «Comprobante de venta» y nunca «Factura». El día
-- que se integre la facturación fiscal va a hacer falta otra entidad, y tener
-- dos cosas llamadas igual sería el problema caro. El nombre de la tabla se
-- queda como está —renombrarla ahora costaría más de lo que aclara—, pero este
-- comentario es la fuente de verdad de qué contiene.
COMMENT ON TABLE public.quote_invoices IS
  'COMPROBANTE DE VENTA interno emitido al cliente: numeración propia (invoice_counters), no es el documento fiscal del SIN. NO confundir con quotes.invoice_* , que son los datos de la factura del PROVEEDOR (costo de importación). Se anula, nunca se borra.';
