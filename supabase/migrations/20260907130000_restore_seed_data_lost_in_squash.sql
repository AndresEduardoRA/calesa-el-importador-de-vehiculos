-- =============================================================================
-- 20260907130000 — Restaurar seed data perdida en el squash de migraciones
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- El commit 3ea6876 aplastó ~60 migraciones en
-- `20260907123007_remote_schema.sql`, que es un dump SCHEMA-ONLY (igual que el
-- dump original de 20260824040742). Eso volvió a tirar el mismo tipo de dato
-- que ya se había perdido una vez (ver el comment histórico de
-- 20260824040743_rbac_catalog_seed.sql, que esta migración reincorpora tal
-- cual): filas sembradas por `INSERT` en migraciones individuales, que un dump
-- de schema no captura.
--
-- Esta migración junta, de las migraciones borradas por ese squash, TODO el
-- `INSERT` de nivel superior que no sobrevivió en ninguna otra parte (ni en el
-- dump, ni ya duplicado en `supabase/seed/01_base.sql`):
--
--   · `public.permissions` / `public.roles` / `public.role_permissions` — sin
--     esto `supabase db reset` ni siquiera llega a crear el primer usuario
--     (rbac_sync_user_primary_role() aborta: "No hay ningún rol con key
--     advisor").
--   · `storage.buckets` — los 6 buckets (avatars, catalog, office,
--     quote-files, vehicle-files, catalog-files). Sin esto la app local no
--     puede subir nada aunque las policies de storage.objects se lean bien.
--   · `public.quote_depreciation_factors` — 27 filas: sin ellas el cotizador
--     USA/China no tiene de dónde sacar el factor del año.
--   · `public.lead_origins` — 9 filas (8 originales + "web"): catálogo que
--     reemplazó al enum lead_origin: sin filas, no se puede crear un lead
--     con origen.
--   · `public.web_faqs` — 10 filas de contenido del sitio público.
--
-- NO se duplican acá (ya cubiertos, verificado antes de escribir esto):
--   · `quote_formula_versions` (v1 usa/china/office) y `web_settings` (fila
--     singleton id=1): el mismo INSERT ya vive en
--     `supabase/seed/01_base.sql` (secciones "1b"/"1c"), que corre después de
--     las migraciones en cada `db reset`.
--   · `web_advisor_queue`: su INSERT original era un backfill desde
--     `profiles` (vacía en un reset recién creado, no-op); hacia adelante lo
--     mantiene el trigger `trg_profiles_web_queue` / `web_advisor_queue_sync()`,
--     que sí quedó en el dump de schema.
--
-- Todo INSERT de acá es idéntico línea por línea al de la migración original
-- borrada (mismo ON CONFLICT DO NOTHING/DO UPDATE), así que aplicar esto en un
-- ambiente que ya tiene los datos (producción) es un no-op.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.permissions — 11 filas
-- -----------------------------------------------------------------------------
INSERT INTO public.permissions (key, module, resource, action, name, description, enforced_at, sort_order)
VALUES
  ('logistics.document.write', 'logistics', 'document', 'write',
   'Gestionar documentos del vehículo',
   'Subir, reemplazar y borrar los documentos logísticos de un vehículo (título, DUI, facturas) y sus archivos en Storage. Sin esta clave la ficha es de solo lectura.',
   'rls:vehicle_documents(insert,update,delete), storage:vehicle-files', 10),

  ('logistics.expense.write', 'logistics', 'expense', 'write',
   'Registrar gastos del vehículo',
   'Crear, editar y borrar los gastos imputados a un vehículo. Alimentan el margen, así que quien los escribe mueve el resultado económico de la unidad.',
   'rls:vehicle_expenses(insert,update,delete)', 20),

  ('logistics.shipment.write', 'logistics', 'shipment', 'write',
   'Gestionar embarques',
   'Crear y editar embarques y la asignación de vehículos a cada uno.',
   'rls:shipments(insert,update,delete), rls:shipment_vehicles(insert,update,delete)', 30),

  ('logistics.customs.write', 'logistics', 'customs', 'write',
   'Gestionar declaraciones de aduana',
   'Crear y editar declaraciones aduaneras y los vehículos que ampara cada una.',
   'rls:customs_declarations(insert,update,delete), rls:customs_declaration_vehicles(insert,update,delete)', 40),

  ('logistics.catalog.write', 'logistics', 'catalog', 'write',
   'Editar catálogos de logística',
   'Mantener los tipos de documento y las categorías de gasto. Son catálogos transversales: un cambio acá afecta a todos los vehículos.',
   'rls:document_types(all), rls:expense_categories(all)', 50),

  ('logistics.margin.read', 'logistics', 'margin', 'read',
   'Ver el margen del vehículo',
   'Consultar el margen calculado de un vehículo (precio, costos y utilidad). Es información económica sensible, separada del resto de la ficha logística.',
   'fn:get_vehicle_margin', 60),

  ('logistics.state_config.write', 'logistics', 'state_config', 'write',
   'Configurar requisitos de estado',
   'Definir qué documentos bloquean cada transición de estado del vehículo. Toca el motor de estados entero, por eso queda solo en el rol dueño.',
   'rls:vehicle_state_requirements(all)', 70),

  ('logistics.read.all', 'logistics', 'read', 'all',
   'Ver la logística de todos los vehículos',
   'Levantar el alcance por fila: ver documentos, gastos, embarques y aduana de cualquier vehículo, no solo de los que tocan a los leads propios.',
   'rls:shipments(select), rls:shipment_vehicles(select), rls:customs_declarations(select), rls:customs_declaration_vehicles(select), rls:vehicle_documents(select), rls:vehicle_expenses(select), fn:can_access_vehicle_logistics', 80),

  ('rbac.role.read', 'rbac', 'role', 'read',
   'Ver roles y permisos',
   'Abrir la pantalla de roles y la matriz de permisos.',
   'pendiente: no tiene punto de enforcement propio. Las cuatro tablas del RBAC son de lectura abierta para cualquier autenticado; hoy esta clave solo gatea la pantalla en el frontend. Está en el catálogo porque es una de las tres que el invariante anti-bloqueo de §9.1 exige conservar en el rol dueño.', 90),

  ('rbac.role.write', 'rbac', 'role', 'write',
   'Crear y editar roles',
   'Crear, editar y borrar roles, y cambiar qué permisos contiene cada uno. Junto con la de asignación, es una de las dos claves que definen a un administrador de permisos.',
   'fn:rbac_create_role, fn:rbac_update_role, fn:rbac_delete_role, fn:rbac_set_role_permissions', 100),

  ('rbac.user_role.write', 'rbac', 'user_role', 'write',
   'Asignar roles a personas',
   'Otorgar y revocar roles a los usuarios. Se separa de la de diseño de roles para permitir el reparto "asigna roles existentes pero no diseña roles nuevos" (§4.7).',
   'fn:rbac_grant_role, fn:rbac_revoke_role', 110)
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. public.roles — los 3 roles de sistema
-- -----------------------------------------------------------------------------
INSERT INTO public.roles (key, name, description, color, is_system, sort_order)
VALUES
  ('owner', 'Dueño',
   'Rol base con acceso total, incluida la administración de roles y permisos.',
   NULL, true, 30),
  ('admin', 'Administrador',
   'Rol base de gestión: opera toda la logística y asigna roles, pero no diseña roles nuevos ni configura el motor de estados.',
   NULL, true, 20),
  ('advisor', 'Asesor',
   'Rol base comercial: trabaja sobre sus propios leads y vehículos. No tiene permisos de logística ni de administración.',
   NULL, true, 10)
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. public.role_permissions — 19 pares
-- -----------------------------------------------------------------------------
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, m.permission_key
FROM (VALUES
  ('owner',   'logistics.document.write'),
  ('owner',   'logistics.expense.write'),
  ('owner',   'logistics.shipment.write'),
  ('owner',   'logistics.customs.write'),
  ('owner',   'logistics.catalog.write'),
  ('owner',   'logistics.margin.read'),
  ('owner',   'logistics.state_config.write'),
  ('owner',   'logistics.read.all'),
  ('owner',   'rbac.role.read'),
  ('owner',   'rbac.role.write'),
  ('owner',   'rbac.user_role.write'),

  ('admin',   'logistics.document.write'),
  ('admin',   'logistics.expense.write'),
  ('admin',   'logistics.shipment.write'),
  ('admin',   'logistics.customs.write'),
  ('admin',   'logistics.catalog.write'),
  ('admin',   'logistics.margin.read'),
  ('admin',   'logistics.read.all'),
  ('admin',   'rbac.user_role.write')
) AS m(role_key, permission_key)
JOIN public.roles r ON r.key = m.role_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. storage.buckets — los 6 buckets
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 10485760, NULL),
  ('catalog', 'catalog', true, 10485760, NULL),
  ('office', 'office', true, 5242880, ARRAY[
    'image/webp',
    'image/jpeg',
    'image/png'
  ]),
  ('quote-files', 'quote-files', false, 20971520, NULL),
  ('vehicle-files', 'vehicle-files', false, 20971520, ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ]),
  ('catalog-files', 'catalog-files', false, 20971520, ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ])
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. public.quote_depreciation_factors — 27 filas
-- -----------------------------------------------------------------------------
INSERT INTO public.quote_depreciation_factors (scope, year, factor, sort_order)
VALUES
  ('usa',      2026, 1.0,   0),
  ('usa',      2025, 0.8,   1),
  ('usa',      2024, 0.64,  2),
  ('usa',      2023, 0.512, 3),
  ('usa',      2022, 0.41,  4),
  ('usa',      2021, 0.328, 5),
  ('usa',      2020, 0.328, 6),
  ('usa',      2019, 0.328, 7),
  ('usa',      2018, 0.326, 8),

  ('usa_moto', 2026, 5,     0),
  ('usa_moto', 2025, 10,    1),
  ('usa_moto', 2024, 20,    2),
  ('usa_moto', 2023, 25,    3),
  ('usa_moto', 2022, 30,    4),
  ('usa_moto', 2021, 30,    5),
  ('usa_moto', 2020, 30,    6),
  ('usa_moto', 2019, 30,    7),
  ('usa_moto', 2018, 30,    8),

  ('china',    2026, 1.0,   0),
  ('china',    2025, 0.8,   1),
  ('china',    2024, 0.64,  2),
  ('china',    2023, 0.512, 3),
  ('china',    2022, 0.41,  4),
  ('china',    2021, 0.328, 5),
  ('china',    2020, 0.328, 6),
  ('china',    2019, 0.328, 7),
  ('china',    2018, 0.326, 8)
ON CONFLICT (scope, year) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. public.lead_origins — 9 filas (8 originales + "web")
-- -----------------------------------------------------------------------------
INSERT INTO "public"."lead_origins" ("key","label","color","icon_name","sort_order","is_active") VALUES
  ('facebook',     'Facebook',     '#1877f2', 'FaFacebook',      0, true),
  ('instagram',    'Instagram',    '#e1306c', 'FaInstagram',     1, true),
  ('tiktok',       'TikTok',       '#25F4EE', 'FaTiktok',        2, true),
  ('x',            'X',            '#536471', 'FaXTwitter',      3, true),
  ('whatsapp',     'WhatsApp',     '#25d366', 'FaWhatsapp',      4, true),
  ('youtube',      'YouTube',      '#ff0000', 'FaYoutube',       5, true),
  ('referido',     'Referido',     '#7c3aed', 'FaUserGroup',     6, true),
  ('paracaidista', 'Paracaidista', '#0891b2', 'FaPersonFalling', 7, true)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "public"."lead_origins" ("key", "label", "color", "icon_name", "sort_order", "is_active")
VALUES ('web', 'Sitio web', '#12527E', 'FaGlobe', 8, true)
ON CONFLICT ("key") DO NOTHING;

-- -----------------------------------------------------------------------------
-- 7. public.web_faqs — 10 filas
-- -----------------------------------------------------------------------------
INSERT INTO "public"."web_faqs" ("question","answer","category","sort_order") VALUES
('¿Cuánto tarda importar un vehículo desde Estados Unidos?',
 'Entre 8 y 12 semanas desde que se gana la subasta hasta que el vehículo está nacionalizado y listo para circular. El tramo más variable es el marítimo hasta Iquique y el turno de aduana. En el portal del cliente usted ve en qué fase está el suyo, en todo momento.',
 'usa', 1),
('¿El precio que veo en la ficha es el precio final?',
 'No. En los vehículos de subasta el precio del remate se define recién el día de la puja. Lo que sí le damos antes es una cotización cerrada con todo incluido —transporte, flete, impuestos, trámites y nuestro servicio— para que sepa cuánto va a pagar puesto en Bolivia antes de comprometerse.',
 'usa', 2),
('¿Qué significa que un vehículo tenga título salvage?',
 'Que la aseguradora en Estados Unidos lo declaró pérdida total, casi siempre por un choque o por granizo. No quiere decir que sea irrecuperable: buena parte del parque importado en Bolivia entra así y queda impecable después de chapería. Lo importante es leer el daño declarado, ver las fotos y decidir con información. Su asesor le dice cuáles conviene y cuáles no.',
 'usa', 3),
('¿Cuánto cuesta nacionalizar un vehículo en Bolivia?',
 'Depende del valor CIF, del año, del tipo de vehículo y de la cilindrada. Los tributos principales son el Gravamen Arancelario, el IVA y, según el caso, el ICE, más los gastos de despacho. En la cotización se lo desglosamos línea por línea: no hay un número escondido al final.',
 'legal', 4),
('¿Puedo importar un vehículo de cualquier año?',
 'No. La normativa boliviana limita la antigüedad de los vehículos importados y prohíbe algunos tipos. Antes de que usted ponga un peso, verificamos que el vehículo que le gustó sea importable. Es lo primero que revisamos.',
 'legal', 5),
('¿Qué diferencia hay entre los vehículos de Estados Unidos, los de China y los que están en oficina?',
 'Los de Estados Unidos se compran en subasta: mejor precio, más variedad, y una espera de dos a tres meses. Los de China son unidades nuevas que traemos por contenedor, con garantía de fábrica. Los que están en oficina ya están en Bolivia, nacionalizados y con papeles al día: los ve, los maneja y se los lleva.',
 'general', 6),
('¿Cómo sé en qué anda mi vehículo?',
 'Su asesor le entrega un acceso al portal del cliente. Con ese código usted ve la fase en la que está, dónde se encuentra, los documentos del proceso y los pagos registrados. Sin llamar a nadie y a cualquier hora.',
 'general', 7),
('¿Cómo se paga?',
 'Por etapas, no todo al principio. Se paga la participación en la subasta, después el vehículo ganado y finalmente los gastos de importación y nacionalización. Cada pago que usted hace queda registrado y visible en su portal. No cobramos nada por el sitio web ni por WhatsApp: todo pago se coordina con su asesor.',
 'pagos', 8),
('¿Qué pasa si pierdo la subasta?',
 'No pasa nada malo: se busca otra unidad. La garantía de participación no se pierde, queda para la próxima puja. Justamente por eso conviene ir con dos o tres opciones en mente en vez de enamorarse de un solo lote.',
 'usa', 9),
('¿Trabajan en todo el país?',
 'Sí. Coordinamos la entrega en el departamento que le quede cómodo. Su asesor le explica cómo funciona en su caso antes de que decida.',
 'general', 10)
ON CONFLICT DO NOTHING;
