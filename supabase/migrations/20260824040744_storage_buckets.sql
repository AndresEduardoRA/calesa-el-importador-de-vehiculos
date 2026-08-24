-- =============================================================================
-- 20260824040744 — Los 5 buckets de Storage
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `20260824040742_remote_schema.sql` es un dump del schema `public` únicamente.
-- Las políticas de storage.objects sí viajan en él —están las de los cinco
-- buckets: avatars, catalog, office, quote-files y vehicle-files— pero
-- storage.buckets no: en una base recién creada quedan 0 filas y todas esas
-- políticas apuntan a buckets que no existen. Resultado: la app local no puede
-- subir NADA (avatar, imágenes de catálogo, fotos del catálogo Oficina,
-- adjuntos de cotización, documentos logísticos), aunque las políticas se lean
-- perfectas.
--
-- Es la deuda que el snippet 20260731100003 ya dejaba anotada por escrito:
--   «el bucket 'quote-files' NO está versionado en ninguna parte — ni en
--    remote_schema.sql (que es un dump del schema public únicamente, sin
--    storage) ni en migrations/. En la BD local ni siquiera existe: hay una
--    política huérfana 'quote_files_select_auth' sobre storage.objects
--    apuntando a un bucket inexistente. Versionar quote-files, avatars y
--    catalog con el mismo patrón es la misma deuda.»
-- Esto la salda para los cinco.
--
-- NO bloquea `supabase db reset` (ningún seed escribe en Storage): va acá
-- porque sin esto el reset queda en verde y la app igual no funciona.
--
-- PÚBLICO vs PRIVADO — no es una elección, se deduce de las políticas del dump.
-- El criterio de fondo (CLAUDE.md, «Imágenes subidas por el usuario») no es
-- imagen vs. documento sino a quién tiene que llegar el archivo: las fotos de
-- catálogo son material de venta que se manda por WhatsApp y pasa por el editor
-- Konva de `share`, así que necesitan URL pública estable; un DUI o un título
-- escaneado es evidencia y va privado.
--   · avatars  → avatar_select_public / avatars_select_public son TO public,
--                y src/features/perfil/actions/actions.ts arma la URL a mano
--                como /storage/v1/object/public/avatars/... ⇒ público.
--   · catalog  → catalog_read_public / catalog_select_public son TO public ⇒ público.
--   · office   → office_select_public es TO public ⇒ público.
--   · quote-files   → solo authenticated, y quote-attachments.client.ts sirve
--                     los archivos con createSignedUrl() ⇒ privado.
--   · vehicle-files → solo authenticated + signed URLs ⇒ privado.
--
-- MIME TYPES: solo se restringen vehicle-files y office. El primero copia
-- literalmente la lista del snippet 20260731100003 (es configuración real y
-- justificada allí); el segundo la de la migración 20260820120000, que la
-- justifica con el `accept` de su propia UI. Los otros tres van con
-- allowed_mime_types NULL a propósito: sus UIs no declaran `accept` ni validan
-- tipo (los adjuntos de cotización aceptan cualquier archivo), así que poner
-- una lista inventada acá haría fallar EN LOCAL subidas que en producción
-- funcionan. Restringir de menos es el lado seguro cuando la configuración real
-- del remoto no es observable.
--
-- Idempotente: ON CONFLICT (id) DO NOTHING.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  -- Ruta: <user_id>/avatar. El límite espeja MAX_FILE de
  -- src/features/perfil/components/profile-form.tsx (10 MB antes de comprimir).
  ('avatars', 'avatars', true, 10485760, NULL),

  -- Imágenes del catálogo, nombradas por hash de contenido
  -- (src/features/cotizaciones/lib/catalog-images.ts). Subida desde
  -- catalog-vehicle-modal.tsx con accept="image/*".
  ('catalog', 'catalog', true, 10485760, NULL),

  -- Fotos del catálogo Oficina (venta en plaza). Parámetros de la migración
  -- 20260820120000: 5 MB y solo los tres formatos que produce
  -- compressImage() más los que acepta su UI.
  ('office', 'office', true, 5242880, ARRAY[
    'image/webp',
    'image/jpeg',
    'image/png'
  ]),

  -- Adjuntos de cotización. Privado: se sirven con signed URL.
  -- Sin lista de MIME: la UI no restringe tipo.
  ('quote-files', 'quote-files', false, 20971520, NULL),

  -- Documentos logísticos del vehículo (título, DUI, facturas) y comprobantes
  -- de gastos. Parámetros copiados del snippet 20260731100003: privado, 20 MB
  -- (un DUI escaneado o una foto de celular no bajan de 5-8 MB), y HEIC/HEIF
  -- incluidos porque iOS sube HEIC por defecto y sin eso la evidencia
  -- fotográfica de chapería fallaría al subir.
  ('vehicle-files', 'vehicle-files', false, 20971520, ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ])
ON CONFLICT (id) DO NOTHING;
