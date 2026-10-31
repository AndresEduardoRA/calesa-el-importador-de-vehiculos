-- Tarifas de transporte de la Compra dealer USA: un destino con su precio para 20 Tn y para 40 Tn.
--
-- El modal de ayuda de la celda «Transporte» del cotizador dealer es una tabla de destinos con un precio por contenedor,
-- propia de dealer. Se guarda en `transport_rates` (la tabla de las otras tres rutas) con dos columnas que dicen lo que
-- significan, en vez de reusar `office_price`/`client_price` rotulados «20 Tn»/«40 Tn»: ahí `client_price = 5300` no diría
-- «40 Tn», y cualquier lector futuro de `client_price` leería un contenedor como un precio al cliente. En una tarifa de
-- dealer, `category` es el destino.
--
-- Qué cambia:
--   · transport_rates.price_20 / price_40: numeric(12,2), NULL = «ese destino no tiene precio para ese contenedor».
--   · Dos CHECK: los precios no son negativos, y una tarifa es de UN tipo (precios por contenedor, o precio oficina/cliente,
--     nunca los dos). Las filas que ya existen (USA y China) tienen price_20/price_40 en NULL y los cumplen.
--   · La ruta `dealer` en transport_routes, sin tarifas: los destinos y sus precios los carga admin/owner desde el modal.
--
-- Qué NO cambia: las políticas de RLS (leer: authenticated; gestionar: admin/owner, para toda la tabla, sin mirar la ruta),
-- los GRANT (son de tabla, las columnas nuevas los heredan) ni los datos de USA/China. No crea tablas, funciones ni políticas,
-- así que no hay REVOKE/CREATE POLICY que repetir.
--
-- Despliegue: sin orden. Código viejo contra la base nueva: no lee las columnas nuevas. La ruta `dealer` la pueden crear
-- también admin/owner con el botón «Crear ruta» del modal; ON CONFLICT hace que correr esto después sea inocuo.
-- Rollback: DROP CONSTRAINT de los dos CHECK, DROP COLUMN price_20/price_40 y DELETE de la ruta `dealer` (las tarifas caen en cascada).

BEGIN;

ALTER TABLE public.transport_rates
  ADD COLUMN price_20 numeric(12,2),
  ADD COLUMN price_40 numeric(12,2);

ALTER TABLE public.transport_rates
  ADD CONSTRAINT transport_rates_container_prices_nonneg
    CHECK (
      (price_20 IS NULL OR price_20 >= 0)
      AND (price_40 IS NULL OR price_40 >= 0)
    ),
  ADD CONSTRAINT transport_rates_one_price_kind
    CHECK (
      (price_20 IS NULL AND price_40 IS NULL)
      OR (office_price IS NULL AND client_price IS NULL)
    );

COMMENT ON COLUMN public.transport_rates.price_20 IS
  'Precio del destino (category) para un contenedor de 20 Tn. Sólo la ruta `dealer`; NULL = sin precio para ese contenedor. Excluyente con office_price/client_price.';
COMMENT ON COLUMN public.transport_rates.price_40 IS
  'Precio del destino (category) para un contenedor de 40 Tn. Sólo la ruta `dealer`; NULL = sin precio para ese contenedor. Excluyente con office_price/client_price.';

INSERT INTO public.transport_routes (key, name, sort_order)
VALUES ('dealer', 'Transporte dealer USA', 4)
ON CONFLICT (key) DO NOTHING;

COMMIT;
