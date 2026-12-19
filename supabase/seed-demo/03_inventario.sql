-- =============================================================================
-- SEED 3 — INVENTARIO
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Los tres inventarios de la app, que son cosas distintas y NO se mezclan:
--
--   · public.vehicles        — unidades importadas desde subasta USA. Es el que
--                              recorre el motor de estados y alimenta logística.
--   · public.catalog_vehicles— catálogo China (tab China del cotizador): modelos
--                              de fábrica, no unidades físicas. Se cotizan por
--                              FOB, no por lote.
--   · public.office_vehicles — catálogo Oficina (venta en plaza): unidades ya en
--                              Bolivia que se venden sin importar nada.
--
-- Volumen: 70 vehículos USA repartidos por las 24 fases, con ≥26 en una sola
-- para que el tablero de logística tenga una columna que pagine
-- (BOARD_COLUMN_PAGE_SIZE = 25). 12 modelos de China y 20 unidades de Oficina.
--
-- IDs deterministas: los vehículos son 'd0000000-0000-0000-0000-<12 dígitos>'
-- generados desde el índice de la serie, para que 04-07 puedan referenciarlos
-- sin adivinar. Nada de uuid_generate_v4() en filas que otras filas referencian.
--
-- Depende de: 01_base.sql (perfiles, estados) y 02_catalogos.sql (puertos,
-- categorías del catálogo China).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. VEHÍCULOS USA — 70
-- -----------------------------------------------------------------------------
-- Se generan con generate_series y se les asigna estado por bloques, en vez de
-- escribir 70 INSERT a mano: el dato importante acá es la DISTRIBUCIÓN por fase
-- (que es lo que se prueba), no el detalle de cada unidad.
--
-- Reparto de current_state_id:
--   · 26 en '…017' (En patio/warehouse USA) → columna que pagina en el tablero.
--   · el resto se reparte por las demás fases activas, incluidas las de venta.
--   · 4 quedan con deleted_at (borrado suave) y NO deben salir en ningún listado.
--     Se eligen repartidos, no al final: los últimos índices son los estados
--     finales de venta y quedarían sin unidades vivas. Desde
--     20260918110000_papelera_estructura.sql también quedan con
--     trash_batch_id (ver el INSERT en public.trash_batches más abajo): el
--     CHECK vehicles_trash_pair_chk exige el par en toda fila nueva —NOT
--     VALID sólo exime a las filas que ya existían ANTES de esa migración,
--     no a las que este seed inserta después—, así que el lote legacy tiene
--     que existir para que este mismo INSERT no lo viole. No es la adopción
--     real del legado de producción (esa es la Etapa 6 de
--     `docs/DECISIONES.md` › «Vehículos, catálogo y papelera», todavía sin migrar): es sólo mantener
--     consistente, bajo el CHECK nuevo, el fixture "USA borrado sin lote"
--     que este seed ya reproducía desde antes de la papelera.
--
-- `lot` es el número de lote de la subasta; el índice único real es
-- compuesto (platform, lot) — dos plataformas pueden asignar el mismo
-- número. Acá todo es Copart, así que platform va fijo.
-- -----------------------------------------------------------------------------

-- Un lote `legacy` por vehículo (no uno compartido: es lo que produciría la
-- Etapa 6 real, "un lote legacy por cada USA con deleted_at"). Tiene que
-- insertarse antes que los vehículos por vehicles_trash_batch_id_fkey.
INSERT INTO public.trash_batches (id, kind, created_by, created_at, purge_after, status)
SELECT
  ('e0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  'legacy',
  '00000000-0000-0000-0000-000000000002'::uuid,
  now() - make_interval(days => (i % 9) + 1),
  now() + interval '30 days',
  'trashed'
FROM (VALUES (12), (25), (43), (56)) AS t(i);

INSERT INTO public.vehicles (
  id, lot, name, year, transmission, color, location, vin, mileage,
  vehicle_type, body_style, fuel_type, engine_type, drivetrain, cylinders,
  title_code, primary_damage, secondary_damage, run_and_drive, has_key,
  estimated_retail_value, buy_now_price, sale_status, sale_flags,
  auction_date, auction_end_at, auction_end_utc, yard_time_zone,
  source_url, platform, image_url, image_url_2, image_url_3,
  port_id, current_state_id, created_by, updated_by, last_scraped_at,
  created_at, updated_at, deleted_at, deleted_by, trash_batch_id
)
SELECT
  ('d0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  (56000000 + i * 137)::text,
  m.brand || ' ' || m.model,
  m.year,
  m.transmission,
  (ARRAY['Blanco','Negro','Gris','Plata','Azul','Rojo','Beige'])[1 + (i % 7)],
  (ARRAY['CA - Los Angeles','TX - Houston','GA - Atlanta','FL - Miami','NV - Las Vegas','AZ - Phoenix'])[1 + (i % 6)],
  'JT' || lpad((100000 + i * 7919)::text, 15, '0'),
  18000 + (i * 3137) % 160000,
  m.vehicle_type,
  m.body_style,
  m.fuel_type,
  m.engine_type,
  (ARRAY['FWD','AWD','RWD','4WD'])[1 + (i % 4)],
  m.cylinders,
  (ARRAY['CLEAR','SALVAGE','SALVAGE','CLEAR','REBUILT'])[1 + (i % 5)],
  (ARRAY['Front End','Rear End','Side','Hail','Water/Flood','Minor Dent/Scratches','All Over'])[1 + (i % 7)],
  CASE WHEN i % 3 = 0 THEN (ARRAY['Undercarriage','Side','Rear End'])[1 + (i % 3)] END,
  (i % 4) <> 0,
  (i % 5) <> 0,
  m.retail,
  CASE WHEN i % 4 = 0 THEN round(m.retail * 0.55) END,
  s.sale_status,
  -- Solo los 4 valores que admite vehicles_sale_flags_check.
  CASE WHEN i % 6 = 0 THEN ARRAY['BUY_NOW'] WHEN i % 6 = 3 THEN ARRAY['PRE_BID_OPEN','HAS_RESERVE'] WHEN i % 6 = 1 THEN ARRAY['PURE_SALE'] ELSE ARRAY[]::text[] END,
  (now() - make_interval(days => 90 - i))::date,
  s.auction_end_at,
  s.auction_end_at,
  'America/Los_Angeles',
  'https://www.copart.com/lot/' || (56000000 + i * 137)::text,
  'copart',
  'https://picsum.photos/seed/veh' || i || 'a/800/600',
  'https://picsum.photos/seed/veh' || i || 'b/800/600',
  'https://picsum.photos/seed/veh' || i || 'c/800/600',
  s.port_id,
  s.state_id,
  s.creator,
  s.creator,
  now() - make_interval(hours => (i % 48)),
  now() - make_interval(days => 120 - i),
  now() - make_interval(days => (i % 15)),
  -- Borrado suave: se eligen índices repartidos (no los últimos) para no dejar
  -- sin unidades vivas a los estados finales de venta, que son 67-69.
  CASE WHEN i IN (12, 25, 43, 56) THEN now() - make_interval(days => (i % 9) + 1) END,
  CASE WHEN i IN (12, 25, 43, 56) THEN '00000000-0000-0000-0000-000000000002'::uuid END,
  CASE WHEN i IN (12, 25, 43, 56) THEN ('e0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid END
FROM generate_series(1, 70) AS i
CROSS JOIN LATERAL (
  SELECT * FROM (VALUES
    ('Toyota',    'RAV4',        2022, 'automatic'::public.transmission_type, 'SUV',      'SUV',           'Gasolina',  '2.5L I4',      '4',  28500::numeric),
    ('Toyota',    'Corolla',     2021, 'cvt'::public.transmission_type,       'Automóvil','Sedan',         'Gasolina',  '1.8L I4',      '4',  19800::numeric),
    ('Honda',     'CR-V',        2023, 'cvt'::public.transmission_type,       'SUV',      'SUV',           'Gasolina',  '1.5L Turbo',   '4',  31200::numeric),
    ('Ford',      'F-150',       2020, 'automatic'::public.transmission_type, 'Pickup',   'Crew Cab',      'Gasolina',  '5.0L V8',      '8',  38900::numeric),
    ('Chevrolet', 'Silverado',   2021, 'automatic'::public.transmission_type, 'Pickup',   'Double Cab',    'Gasolina',  '5.3L V8',      '8',  36400::numeric),
    ('Nissan',    'Sentra',      2022, 'cvt'::public.transmission_type,       'Automóvil','Sedan',         'Gasolina',  '2.0L I4',      '4',  18600::numeric),
    ('Toyota',    'Prius',       2023, 'cvt'::public.transmission_type,       'Automóvil','Hatchback',     'Híbrido',   '1.8L Hybrid',  '4',  26700::numeric),
    ('Jeep',      'Grand Cherokee',2020,'automatic'::public.transmission_type,'SUV',      'SUV',           'Gasolina',  '3.6L V6',      '6',  33800::numeric),
    ('Hyundai',   'Tucson',      2022, 'automatic'::public.transmission_type, 'SUV',      'SUV',           'Gasolina',  '2.5L I4',      '4',  27300::numeric),
    ('Tesla',     'Model 3',     2022, 'other'::public.transmission_type,     'Automóvil','Sedan',         'Eléctrico', 'Dual Motor',   NULL, 39500::numeric),
    ('Mazda',     'CX-5',        2021, 'automatic'::public.transmission_type, 'SUV',      'SUV',           'Gasolina',  '2.5L I4',      '4',  26900::numeric),
    ('Subaru',    'Outback',     2023, 'cvt'::public.transmission_type,       'SUV',      'Wagon',         'Gasolina',  '2.5L H4',      '4',  30100::numeric),
    ('Kia',       'Sportage',    2022, 'automatic'::public.transmission_type, 'SUV',      'SUV',           'Gasolina',  '2.4L I4',      '4',  25400::numeric),
    ('Toyota',    'Hilux',       2021, 'manual'::public.transmission_type,    'Pickup',   'Double Cab',    'Diésel',    '2.8L I4 TD',   '4',  34200::numeric)
  ) AS t(brand, model, year, transmission, vehicle_type, body_style, fuel_type, engine_type, cylinders, retail)
  OFFSET (i - 1) % 14 LIMIT 1
) AS m
CROSS JOIN LATERAL (
  SELECT
    -- 26 unidades en "En patio/warehouse USA": la columna que pagina.
    CASE
      WHEN i BETWEEN 1  AND 26 THEN 'b0000000-0000-0000-0000-000000000017'
      WHEN i BETWEEN 27 AND 30 THEN 'b0000000-0000-0000-0000-000000000001'  -- En subasta
      WHEN i BETWEEN 31 AND 32 THEN 'b0000000-0000-0000-0000-000000000002'  -- Pendiente de resultado
      WHEN i BETWEEN 33 AND 35 THEN 'b0000000-0000-0000-0000-000000000003'  -- Subasta ganada
      WHEN i = 36              THEN 'b0000000-0000-0000-0000-000000000004'  -- Subasta perdida (final)
      WHEN i BETWEEN 37 AND 39 THEN 'b0000000-0000-0000-0000-000000000016'  -- Grúa a patio USA
      WHEN i BETWEEN 40 AND 44 THEN 'b0000000-0000-0000-0000-000000000018'  -- Embarcado
      WHEN i BETWEEN 45 AND 47 THEN 'b0000000-0000-0000-0000-000000000019'  -- Arribado a puerto Chile
      WHEN i BETWEEN 48 AND 50 THEN 'b0000000-0000-0000-0000-000000000020'  -- En chapería
      WHEN i BETWEEN 51 AND 52 THEN 'b0000000-0000-0000-0000-000000000021'  -- Chapería finalizada
      WHEN i BETWEEN 53 AND 54 THEN 'b0000000-0000-0000-0000-000000000022'  -- Tránsito terrestre
      WHEN i BETWEEN 55 AND 57 THEN 'b0000000-0000-0000-0000-000000000023'  -- Nacionalización
      WHEN i BETWEEN 58 AND 59 THEN 'b0000000-0000-0000-0000-000000000024'  -- RUAT en trámite
      WHEN i = 60              THEN 'b0000000-0000-0000-0000-000000000008'  -- Alistamiento final
      WHEN i BETWEEN 61 AND 63 THEN 'b0000000-0000-0000-0000-000000000009'  -- En patio
      WHEN i = 64              THEN 'b0000000-0000-0000-0000-000000000010'  -- Reservado
      WHEN i = 65              THEN 'b0000000-0000-0000-0000-000000000011'  -- Pago parcial
      WHEN i = 66              THEN 'b0000000-0000-0000-0000-000000000012'  -- Pago completo
      WHEN i = 67              THEN 'b0000000-0000-0000-0000-000000000013'  -- En proceso de entrega
      WHEN i = 68              THEN 'b0000000-0000-0000-0000-000000000014'  -- Entregado (final)
      WHEN i = 69              THEN 'b0000000-0000-0000-0000-000000000015'  -- Cancelado (final)
      ELSE                          'b0000000-0000-0000-0000-000000000009'
    END::uuid AS state_id,
    -- Solo los que ya pasaron por embarque tienen puerto asignado.
    CASE
      WHEN i BETWEEN 40 AND 66 THEN (ARRAY[
        'a1000000-0000-0000-0000-000000000001',
        'a1000000-0000-0000-0000-000000000002',
        'a1000000-0000-0000-0000-000000000003'])[1 + (i % 3)]::uuid
      WHEN i BETWEEN 1 AND 39 THEN (ARRAY[
        'a1000000-0000-0000-0000-000000000004',
        'a1000000-0000-0000-0000-000000000005',
        'a1000000-0000-0000-0000-000000000006'])[1 + (i % 3)]::uuid
    END AS port_id,
    -- Solo los que siguen en subasta tienen fecha de cierre futura.
    CASE
      WHEN i BETWEEN 27 AND 30 THEN now() + make_interval(days => i - 26, hours => 3)
      WHEN i BETWEEN 31 AND 32 THEN now() - make_interval(hours => (i - 30) * 6)
      ELSE now() - make_interval(days => 100 - i)
    END AS auction_end_at,
    CASE
      WHEN i BETWEEN 27 AND 30 THEN 'LIVE'
      WHEN i BETWEEN 31 AND 32 THEN 'PENDING'
      WHEN i = 36              THEN 'NO_SALE'
      WHEN i = 69              THEN 'CANCELLED'
      ELSE 'SOLD'
    END::public.sale_status AS sale_status,
    (ARRAY[
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000007'])[1 + (i % 3)]::uuid AS creator
) AS s;


-- -----------------------------------------------------------------------------
-- 2. CATÁLOGO CHINA (catalog_vehicles + imágenes)
-- -----------------------------------------------------------------------------
-- Modelos de fábrica, no unidades. `description` es NOT NULL y no puede quedar
-- en blanco (catalog_vehicles_desc_not_empty). `fob_usd` va NULL en algunos a
-- propósito: el cotizador tiene que manejar el caso "precio a consultar".
-- -----------------------------------------------------------------------------
-- Ficha técnica (brand/displacement_cc/drivetrain/transmission/body_style/
-- mileage_km, 20260901050000_catalog_ficha_tecnica.sql): NULL a propósito
-- donde el vocabulario nuevo no tiene una categoría que aplique (el triciclo
-- y el montacargas no encajan en ningún body_style) — no es un olvido.
-- mileage_km solo tiene dato en la única fila 'used' (JAC iEV7S): la regla
-- "km solo si es usado" es de formulario, no CHECK, pero el seed la respeta.
INSERT INTO public.catalog_vehicles (
  id, category_id, model, description, year, fuel_type, fob_usd, purchase_price_china,
  dimensions, qty_per_40hq, condition, note, is_active, sort_order, created_by,
  brand, displacement_cc, drivetrain, transmission, body_style, mileage_km
) VALUES
  ('a6100000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'BYD Dolphin',        'Hatchback eléctrico urbano, 420 km de autonomía CLTC. El más vendido del catálogo.', 2025, 'electric',      11800.00,  9900.00, '4.15 × 1.77 × 1.57 m', 4, 'new',  'Stock permanente en Guangzhou.',                'true'::boolean, 10, '00000000-0000-0000-0000-000000000001', 'BYD',        NULL, 'delantera', 'other',     'auto',      NULL),
  ('a6100000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000001', 'BYD Seagull',        'Citycar eléctrico de entrada, 305 km CLTC. Opción más barata para ciudad.',          2025, 'electric',       8600.00,  7200.00, '3.78 × 1.72 × 1.54 m', 6, 'new',  NULL,                                            'true'::boolean, 20, '00000000-0000-0000-0000-000000000001', 'BYD',        NULL, 'delantera', 'other',     'auto',      NULL),
  ('a6100000-0000-0000-0000-000000000003', 'a7000000-0000-0000-0000-000000000001', 'Geely Geometry E',   'Hatchback eléctrico compacto con equipamiento alto para el precio.',                 2024, 'electric',       9400.00,  7900.00, '4.01 × 1.76 × 1.59 m', 5, 'new',  NULL,                                            'true'::boolean, 30, '00000000-0000-0000-0000-000000000001', 'Geely',      NULL, 'delantera', 'other',     'auto',      NULL),
  ('a6100000-0000-0000-0000-000000000004', 'a7000000-0000-0000-0000-000000000001', 'Changan Lumin',      'Microauto eléctrico de 4 plazas. Muy pedido para flotas de reparto.',                2025, 'electric',       7300.00,  6100.00, '3.27 × 1.70 × 1.55 m', 8, 'new',  'Se piden mínimo 4 unidades.',                   'true'::boolean, 40, '00000000-0000-0000-0000-000000000001', 'Changan',    NULL, 'trasera',   'other',     'auto',      NULL),
  ('a6100000-0000-0000-0000-000000000005', 'a7000000-0000-0000-0000-000000000002', 'BYD Atto 3',         'SUV eléctrica compacta, 480 km CLTC, la más pedida del segmento.',                   2025, 'electric',      17900.00, 15200.00, '4.46 × 1.87 × 1.62 m', 3, 'new',  NULL,                                            'true'::boolean, 10, '00000000-0000-0000-0000-000000000001', 'BYD',        NULL, 'delantera', 'other',     'crossover', NULL),
  ('a6100000-0000-0000-0000-000000000006', 'a7000000-0000-0000-0000-000000000002', 'Chery Tiggo 7 Pro',  'SUV a gasolina 1.5 turbo, caja CVT. Alternativa para quien no quiere eléctrico.',    2024, 'gasoline',      13500.00, 11400.00, '4.50 × 1.84 × 1.75 m', 3, 'new',  NULL,                                            'true'::boolean, 20, '00000000-0000-0000-0000-000000000001', 'Chery',      1500, 'delantera', 'cvt',       'crossover', NULL),
  ('a6100000-0000-0000-0000-000000000007', 'a7000000-0000-0000-0000-000000000002', 'Haval Jolion HEV',   'SUV híbrida autorrecargable. Consumo de 4.9 l/100 km declarado.',                    2025, 'hybrid',        16200.00, 13800.00, '4.47 × 1.84 × 1.62 m', 3, 'new',  NULL,                                            'true'::boolean, 30, '00000000-0000-0000-0000-000000000001', 'Haval',      1500, 'delantera', 'automatic', 'crossover', NULL),
  ('a6100000-0000-0000-0000-000000000008', 'a7000000-0000-0000-0000-000000000002', 'Great Wall Poer',    'Pickup diésel doble cabina 4×4. Se cotiza a pedido según configuración.',            2025, 'diesel',            NULL, 14900.00, '5.41 × 1.88 × 1.89 m', 2, 'new',  'FOB a confirmar con fábrica, varía por versión.','true'::boolean, 40, '00000000-0000-0000-0000-000000000001', 'Great Wall', 2000, '4x4',       NULL,        'camioneta', NULL),
  ('a6100000-0000-0000-0000-000000000009', 'a7000000-0000-0000-0000-000000000003', 'Sunra Robo-S',       'Motocicleta eléctrica de reparto, batería extraíble de 72 V.',                       2025, 'electric',       1150.00,   890.00, '1.90 × 0.72 × 1.10 m', 40, 'new', NULL,                                            'true'::boolean, 10, '00000000-0000-0000-0000-000000000001', 'Sunra',      NULL, 'trasera',   'other',     'motocicleta', NULL),
  ('a6100000-0000-0000-0000-000000000010', 'a7000000-0000-0000-0000-000000000003', 'Triciclo carga 1.5T', 'Triciclo eléctrico de carga con caja volcable. Para mercados y distribución.',      2025, 'electric',       1780.00,  1420.00, '3.20 × 1.30 × 1.15 m', 18, 'new', NULL,                                            'true'::boolean, 20, '00000000-0000-0000-0000-000000000001', NULL,         NULL, NULL,        'other',     NULL,        NULL),
  ('a6100000-0000-0000-0000-000000000011', 'a7000000-0000-0000-0000-000000000004', 'Montacargas EP 2T',  'Montacargas eléctrico de 2 toneladas, torre triple. Para patio y galpón.',           2024, 'electric',       9800.00,  8300.00, '2.75 × 1.15 × 2.10 m', 4, 'new',  NULL,                                            'true'::boolean, 10, '00000000-0000-0000-0000-000000000001', 'EP',         NULL, NULL,        'other',     NULL,        NULL),
  ('a6100000-0000-0000-0000-000000000012', 'a7000000-0000-0000-0000-000000000005', 'JAC iEV7S (2022)',   'SUV eléctrica descontinuada. Se mantiene para consultar cotizaciones viejas.',       2022, 'electric',      12400.00, 10600.00, '4.14 × 1.75 × 1.56 m', 4, 'used', 'Ya no se trae. Fábrica discontinuó el modelo.',  'false'::boolean, 10, '00000000-0000-0000-0000-000000000001', 'JAC',        NULL, 'delantera', 'other',     'crossover', 42000);

INSERT INTO public.catalog_vehicle_images (catalog_vehicle_id, url, sort_order)
SELECT cv.id,
       'https://picsum.photos/seed/cat' || right(cv.id::text, 2) || n || '/800/600',
       n * 10
FROM public.catalog_vehicles cv
CROSS JOIN generate_series(1, 3) AS n;

-- Vitrina China: is_public arranca en false por columna a propósito (estas
-- filas cargan fob_usd/purchase_price_china, costo puro), así que se publica
-- de a una. Sin este UPDATE, web.vehiculos_china devuelve cero filas pase lo
-- que pase con web_settings.show_china. Se eligen 4 activas y variadas
-- (hatchback, crossover, camioneta con transmission NULL —buen caso de
-- borde—, motocicleta); public_price_usd es un número fijo de vitrina, no
-- sale de ninguna fórmula real. No se toca la fila JAC iEV7S (used,
-- is_active = false): ese false es a propósito ("discontinuado, se
-- mantiene para el histórico"), no un bug a arreglar acá.
UPDATE public.catalog_vehicles SET is_public = true, public_price_usd = v.precio
  FROM (VALUES
    ('a6100000-0000-0000-0000-000000000001'::uuid, 21500.00), -- BYD Dolphin
    ('a6100000-0000-0000-0000-000000000005'::uuid, 31900.00), -- BYD Atto 3
    ('a6100000-0000-0000-0000-000000000008'::uuid, 26900.00), -- Great Wall Poer
    ('a6100000-0000-0000-0000-000000000009'::uuid,  2200.00)  -- Sunra Robo-S
  ) AS v(id, precio)
 WHERE public.catalog_vehicles.id = v.id;


-- -----------------------------------------------------------------------------
-- 3. CATÁLOGO OFICINA (office_vehicles + imágenes)
-- -----------------------------------------------------------------------------
-- Unidades físicas ya en Bolivia, que se venden sin importar nada. Cubre los 4
-- valores de office_vehicles_status_chk. La vendida lleva sold_at y
-- sold_price_usd; la reservada apunta a un lead que se siembra en 04_crm.sql,
-- así que ese enlace se hace allá (acá quedaría en NULL por orden de FK).
--
-- `source_vehicle_id` en dos unidades: son vehículos que se importaron por el
-- flujo USA y terminaron publicándose en el catálogo de plaza.
-- -----------------------------------------------------------------------------
INSERT INTO public.office_vehicles (
  id, source_vehicle_id, brand, model, year, vin, plate, color, title, description, note,
  condition, mileage_km, transmission, fuel_type, engine_type, drivetrain, body_style,
  doors, passengers, price_usd, price_bob, min_price_usd, is_negotiable, accepts_trade_in,
  status, sold_at, sold_price_usd, location, has_plates, is_active, sort_order,
  published_at, created_by
) VALUES
  ('a7100000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000061', 'Toyota',    'RAV4',      2022, 'JT1000000000000061', '3456ABC', 'Blanco', 'Toyota RAV4 2022 — full equipo',            'Importada por nosotros, mantenimiento al día, un solo dueño en Bolivia.',       'Ya tiene placa. Lista para transferir.',   'used', 38000,  'automatic', 'gasoline',    '2.5L I4',     'AWD', 'SUV',        5, 5, 27500.00, 191675.00, 25800.00, true,  true,  'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 10, now() - interval '22 days', '00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000062', 'Honda',     'CR-V',      2023, 'JT1000000000000062', '3457ABD', 'Negro',  'Honda CR-V 2023 — como nueva',              'Recién nacionalizada, 12.000 km reales. Garantía de motor por 6 meses.',        NULL,                                       'used', 12000,  'cvt',       'gasoline',    '1.5L Turbo',  'AWD', 'SUV',        5, 5, 31900.00, 222343.00, 30000.00, true,  false, 'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 20, now() - interval '15 days', '00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000003', NULL, 'Toyota',    'Corolla',   2021, 'JT2000000000000003', '3458ABE', 'Plata',  'Toyota Corolla 2021 — económico',           'Sedán familiar, bajo consumo. Ideal primer auto.',                              NULL,                                       'used', 54000,  'cvt',       'gasoline',    '1.8L I4',     'FWD', 'Sedan',      4, 5, 18900.00, 131733.00, 17500.00, true,  true,  'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 30, now() - interval '30 days', '00000000-0000-0000-0000-000000000004'),
  ('a7100000-0000-0000-0000-000000000004', NULL, 'Nissan',    'Frontier',  2020, 'JT2000000000000004', '3459ABF', 'Gris',   'Nissan Frontier 2020 4×4',                  'Pickup de trabajo, caja reforzada, 4×4 operativo.',                             'Se aceptan permutas por auto chico.',      'used', 98000,  'manual',    'diesel',      '2.5L I4 TD',  '4WD', 'Double Cab', 4, 5, 24500.00, 170765.00, 23000.00, true,  true,  'available', NULL, NULL, 'Santa Cruz — Patio norte',   true,  true, 40, now() - interval '41 days', '00000000-0000-0000-0000-000000000008'),
  ('a7100000-0000-0000-0000-000000000005', NULL, 'Suzuki',    'Vitara',    2019, 'JT2000000000000005', '3460ABG', 'Rojo',   'Suzuki Vitara 2019',                        'SUV compacta, mantenimiento en concesionario.',                                 NULL,                                       'used', 76000,  'automatic', 'gasoline',    '1.6L I4',     'FWD', 'SUV',        5, 5, 16800.00, 117096.00, 15900.00, true,  false, 'available', NULL, NULL, 'Cochabamba',                 true,  true, 50, now() - interval '9 days',  '00000000-0000-0000-0000-000000000004'),
  ('a7100000-0000-0000-0000-000000000006', NULL, 'Toyota',    'Hilux',     2021, 'JT2000000000000006', '3461ABH', 'Blanco', 'Toyota Hilux 2021 SRV 4×4',                 'La pickup más buscada del mercado. Cuero, cámara, sensores.',                    'Poco margen de negociación.',              'used', 61000,  'automatic', 'diesel',      '2.8L I4 TD',  '4WD', 'Double Cab', 4, 5, 41500.00, 289255.00, 40000.00, false, false, 'reserved',  NULL, NULL, 'Santa Cruz — Patio central', true,  true, 60, now() - interval '18 days', '00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000007', NULL, 'Kia',       'Sportage',  2022, 'JT2000000000000007', '3462ABI', 'Azul',   'Kia Sportage 2022',                         'SUV con garantía vigente de fábrica hasta 2027.',                               NULL,                                       'used', 34000,  'automatic', 'gasoline',    '2.0L I4',     'FWD', 'SUV',        5, 5, 26400.00, 184008.00, 25000.00, true,  true,  'reserved',  NULL, NULL, 'Santa Cruz — Patio central', true,  true, 70, now() - interval '11 days', '00000000-0000-0000-0000-000000000008'),
  ('a7100000-0000-0000-0000-000000000008', NULL, 'Volkswagen','Amarok',    2018, 'JT2000000000000008', '3463ABJ', 'Negro',  'Volkswagen Amarok 2018 V6',                 'Vendida en marzo. Queda publicada para el histórico de ventas.',                 NULL,                                       'used', 132000, 'automatic', 'diesel',      '3.0L V6 TDI', '4WD', 'Double Cab', 4, 5, 32000.00, 223040.00, 30000.00, true,  false, 'sold',      now() - interval '38 days', 31200.00, 'Santa Cruz — Patio central', true, true, 80, now() - interval '95 days', '00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000009', NULL, 'Hyundai',   'Accent',    2020, 'JT2000000000000009', '3464ABK', 'Blanco', 'Hyundai Accent 2020',                       'Sedán económico, ideal para trabajo de aplicación.',                             NULL,                                       'used', 88000,  'automatic', 'gasoline',    '1.6L I4',     'FWD', 'Sedan',      4, 5, 14200.00,  98974.00, 13500.00, true,  true,  'sold',      now() - interval '12 days', 13900.00, 'Santa Cruz — Patio norte',   true, true, 90, now() - interval '60 days', '00000000-0000-0000-0000-000000000005'),
  ('a7100000-0000-0000-0000-000000000010', NULL, 'Chevrolet', 'Sail',      2019, 'JT2000000000000010', '3465ABL', 'Gris',   'Chevrolet Sail 2019',                       'Se retiró de la venta: el dueño decidió quedárselo.',                            'No republicar sin confirmar con el dueño.','used', 71000,  'manual',    'gasoline',    '1.5L I4',     'FWD', 'Sedan',      4, 5, 10900.00,  75973.00,  9800.00, true,  false, 'withdrawn', NULL, NULL, 'Santa Cruz — Patio norte',   true,  true, 100, now() - interval '70 days','00000000-0000-0000-0000-000000000005'),
  ('a7100000-0000-0000-0000-000000000011', NULL, 'Toyota',    'Land Cruiser Prado', 2017, 'JT2000000000000011', '3466ABM', 'Beige', 'Toyota Prado 2017 TX-L',        'Motor 4.0 V6, cuero, 7 asientos. Mecánica impecable.',                          NULL,                                       'used', 145000, 'automatic', 'gasoline',    '4.0L V6',     '4WD', 'SUV',        5, 7, 43900.00, 305983.00, 42000.00, true,  true,  'available', NULL, NULL, 'La Paz',                     true,  true, 110, now() - interval '5 days', '00000000-0000-0000-0000-000000000005'),
  ('a7100000-0000-0000-0000-000000000012', NULL, 'BYD',       'Song Plus',  2024, 'JT2000000000000012', '3467ABN', 'Blanco', 'BYD Song Plus 2024 EV',                    'SUV 100% eléctrica, 505 km de autonomía. Cargador de pared incluido.',           'Único eléctrico en stock de plaza.',       'used', 9000,   'other',     'electric',    'Dual Motor',  'AWD', 'SUV',        5, 5, 34800.00, 242616.00, 33500.00, false, false, 'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 120, now() - interval '3 days', '00000000-0000-0000-0000-000000000004'),
  ('a7100000-0000-0000-0000-000000000013', NULL, 'Mitsubishi','L200',      2019, 'JT2000000000000013', '3468ABO', 'Plata',  'Mitsubishi L200 2019',                      'Pickup de trabajo con 4×4 y barra antivuelco.',                                  NULL,                                       'used', 112000, 'manual',    'diesel',      '2.4L I4 TD',  '4WD', 'Double Cab', 4, 5, 21900.00, 152643.00, 20500.00, true,  true,  'available', NULL, NULL, 'Santa Cruz — Patio norte',   true,  true, 130, now() - interval '27 days','00000000-0000-0000-0000-000000000008'),
  ('a7100000-0000-0000-0000-000000000014', NULL, 'Honda',     'Civic',     2021, 'JT2000000000000014', '3469ABP', 'Negro',  'Honda Civic 2021 Sport',                    'Sedán deportivo, llantas de aleación, pantalla táctil.',                         NULL,                                       'used', 47000,  'cvt',       'gasoline',    '2.0L I4',     'FWD', 'Sedan',      4, 5, 23800.00, 165886.00, 22500.00, true,  false, 'available', NULL, NULL, 'Cochabamba',                 true,  true, 140, now() - interval '33 days','00000000-0000-0000-0000-000000000004'),
  ('a7100000-0000-0000-0000-000000000015', NULL, 'Ford',      'Ranger',    2020, 'JT2000000000000015', '3470ABQ', 'Azul',   'Ford Ranger 2020 XLT',                      'Pickup con 4×4 y control de descenso. Neumáticos nuevos.',                       NULL,                                       'used', 95000,  'automatic', 'diesel',      '3.2L I5 TD',  '4WD', 'Double Cab', 4, 5, 28900.00, 201413.00, 27500.00, true,  true,  'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 150, now() - interval '48 days','00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000016', NULL, 'Nissan',    'Kicks',     2022, 'JT2000000000000016', '3471ABR', 'Rojo',   'Nissan Kicks 2022',                         'SUV urbana, bajo consumo, cámara 360.',                                          NULL,                                       'used', 29000,  'cvt',       'gasoline',    '1.6L I4',     'FWD', 'SUV',        5, 5, 22400.00, 156128.00, 21000.00, true,  false, 'available', NULL, NULL, 'Santa Cruz — Patio central', true,  true, 160, now() - interval '7 days', '00000000-0000-0000-0000-000000000009'),
  ('a7100000-0000-0000-0000-000000000017', NULL, 'Toyota',    'Yaris',     2021, 'JT2000000000000017', '3472ABS', 'Blanco', 'Toyota Yaris 2021',                         'Hatchback de ciudad, muy bajo consumo.',                                         NULL,                                       'used', 58000,  'automatic', 'gasoline',    '1.5L I4',     'FWD', 'Hatchback',  5, 5, 16400.00, 114308.00, 15500.00, true,  true,  'available', NULL, NULL, 'Tarija',                     true,  true, 170, now() - interval '19 days','00000000-0000-0000-0000-000000000009'),
  ('a7100000-0000-0000-0000-000000000018', NULL, 'Jeep',      'Compass',   2020, 'JT2000000000000018', '3473ABT', 'Gris',   'Jeep Compass 2020 Limited',                 'SUV con techo panorámico y asientos de cuero.',                                  NULL,                                       'used', 67000,  'automatic', 'gasoline',    '2.4L I4',     'AWD', 'SUV',        5, 5, 25900.00, 180523.00, 24500.00, true,  false, 'available', NULL, NULL, 'Santa Cruz — Patio norte',   true,  true, 180, now() - interval '52 days','00000000-0000-0000-0000-000000000008'),
  ('a7100000-0000-0000-0000-000000000019', NULL, 'Hyundai',   'Tucson',    2023, 'JT2000000000000019', '3474ABU', 'Negro',  'Hyundai Tucson 2023',                       'Última generación, apenas 8.000 km. Garantía vigente.',                          'Sin placa todavía: en trámite de RUAT.',   'used', 8000,   'automatic', 'gasoline',    '2.5L I4',     'AWD', 'SUV',        5, 5, 33500.00, 233495.00, 32000.00, false, false, 'available', NULL, NULL, 'Santa Cruz — Patio central', false, true, 190, now() - interval '2 days', '00000000-0000-0000-0000-000000000003'),
  ('a7100000-0000-0000-0000-000000000020', NULL, 'Chevrolet', 'Captiva',   2018, 'JT2000000000000020', '3475ABV', 'Plata',  'Chevrolet Captiva 2018 — 7 asientos',       'SUV familiar de 7 plazas. Se vende por cambio de vehículo.',                     NULL,                                       'used', 121000, 'automatic', 'gasoline',    '2.4L I4',     'FWD', 'SUV',        5, 7, 15900.00, 110823.00, 14800.00, true,  true,  'available', NULL, NULL, 'Cochabamba',                 true,  false, 200, now() - interval '80 days','00000000-0000-0000-0000-000000000005');

INSERT INTO public.office_vehicle_images (office_vehicle_id, url, sort_order)
SELECT ov.id,
       'https://picsum.photos/seed/off' || right(ov.id::text, 2) || n || '/800/600',
       n * 10
FROM public.office_vehicles ov
CROSS JOIN generate_series(1, 4) AS n;

COMMIT;
