-- =============================================================================
-- 20260812012811 — Los 4 buckets de Storage
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `20260812012809_remote_schema.sql` es un dump del schema `public` únicamente.
-- Las 26 políticas de storage.objects sí viajan en él, pero storage.buckets no:
-- en una base recién creada quedan 0 filas y las 26 políticas apuntan a cuatro
-- buckets que no existen. Resultado: la app local no puede subir NADA (avatar,
-- imágenes de catálogo, adjuntos de cotización, documentos logísticos), aunque
-- las políticas se lean perfectas.
--
-- Es la deuda que el snippet 20260731100003 ya dejaba anotada por escrito:
--   «el bucket 'quote-files' NO está versionado en ninguna parte — ni en
--    remote_schema.sql (que es un dump del schema public únicamente, sin
--    storage) ni en migrations/. En la BD local ni siquiera existe: hay una
--    política huérfana 'quote_files_select_auth' sobre storage.objects
--    apuntando a un bucket inexistente. Versionar quote-files, avatars y
--    catalog con el mismo patrón es la misma deuda.»
-- Esto la salda para los cuatro.
--
-- NO bloquea `supabase db reset` (ningún seed escribe en Storage): va acá
-- porque sin esto el reset queda en verde y la app igual no funciona.
--
-- PÚBLICO vs PRIVADO — no es una elección, se deduce de las políticas del dump:
--   · avatars  → avatar_select_public / avatars_select_public son TO public,
--                y src/features/perfil/actions/actions.ts arma la URL a mano
--                como /storage/v1/object/public/avatars/... ⇒ público.
--   · catalog  → catalog_read_public / catalog_select_public son TO public ⇒ público.
--   · quote-files   → solo authenticated, y quote-attachments.client.ts sirve
--                     los archivos con createSignedUrl() ⇒ privado.
--   · vehicle-files → solo authenticated + signed URLs ⇒ privado.
--
-- MIME TYPES: solo se restringe vehicle-files, copiando literalmente la lista
-- del snippet 20260731100003 (es configuración real y justificada allí). Los
-- otros tres van con allowed_mime_types NULL a propósito: sus UIs no declaran
-- `accept` ni validan tipo (los adjuntos de cotización aceptan cualquier
-- archivo), así que poner una lista inventada acá haría fallar EN LOCAL subidas
-- que en producción funcionan. Restringir de menos es el lado seguro cuando la
-- configuración real del remoto no es observable.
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
