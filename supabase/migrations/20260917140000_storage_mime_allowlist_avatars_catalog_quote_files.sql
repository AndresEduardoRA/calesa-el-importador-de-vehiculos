-- =============================================================================
-- 20260917140000 — `allowed_mime_types` para `avatars`, `catalog` y
-- `quote-files`, los tres buckets que hasta ahora no lo tenían
-- -----------------------------------------------------------------------------
-- `office`, `web-articles`, `web-testimonials`, `vehicle-files` y
-- `catalog-files` ya tienen su techo de MIME (ver las migraciones que los
-- crean). Estos tres quedaron afuera cuando se creó `storage.buckets`
-- (20260907130000_restore_seed_data_lost_in_squash.sql) — sin la lista,
-- cualquier archivo pasa el chequeo del bucket y la única red es la
-- validación en TypeScript del lado del browser.
--
-- Se aplica recién ahora porque agregar la lista antes de confirmar que
-- TODO camino de escritura a estos tres buckets manda un `contentType`
-- explícito rompería en producción: un `.upload()` sin `contentType` deja
-- que el backend de Storage decida el mimetype, y con la lista puesta un
-- valor fuera de ella (o ausente) se rechaza. Auditoría completa en el
-- resumen de esta tarea (docs/DECISIONES.md no aplica acá, no es una
-- decisión de producto). El único hueco real que apareció fue
-- `quote-attachments.client.ts` (`uploadQuoteAttachment`), que subía sin
-- validar tipo/tamaño y con `contentType` condicionado a que el navegador
-- lo hubiera podido inferir — se le agregó el mismo `validateFile` que ya
-- usan `vehicle-documents.client.ts`/`common-document-upload.client.ts`/
-- `catalog-vehicle-files.client.ts` ANTES de esta migración (mismo commit).
--
-- Los tres sets:
--
--  · `avatars` y `catalog` — ambos se alimentan EXCLUSIVAMENTE de
--    `compressImage()`/`resizeToWebp()` (@/lib/images/compress,
--    @/lib/supabase/avatar), que re-codifican siempre a WebP vía
--    `canvas.toBlob('image/webp', q)`. `canvasToBlob` documenta que si el
--    navegador no soporta codificar WebP, el estándar cae a PNG en
--    silencio — de ahí que la lista incluya `image/png` además de
--    `image/webp` aunque hoy no se vea ningún JPEG saliendo de ese
--    pipeline. Mismo criterio que ya usan `office`/`web-articles`/
--    `web-testimonials` (que agregan `image/jpeg` aunque tampoco lo
--    produzcan): la lista no es "lo que el código de hoy emite", es
--    "lo que un archivo servido en un `<img>` público puede ser sin
--    arriesgar evidencia legal" — no aplica acá (fotos, no documentos), así
--    que se mantiene el mismo trío que las otras tres.
--
--  · `quote-files` — documentos (factura/otro adjunto de cotización), sin
--    pipeline de compresión: mismo set que `vehicle-files`/`catalog-files`
--    (PDF + JPEG/PNG/WEBP/HEIC/HEIF), los otros dos buckets de documentos
--    del repo. HEIC/HEIF adentro a propósito: es documento, no se
--    recomprime, así que no aplica la lógica de "HEIC ilegible en un
--    `<img>`" que sí bloquea en los buckets de fotos — se sirve con
--    signed URL para descarga, no para render.
--
-- `file_size_limit` no se toca: quedó fijado por fuera de las migraciones
-- (ver el resumen de esta tarea) y no es parte de este cambio.
-- =============================================================================

SET search_path = '';

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
WHERE id = 'avatars';

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']
WHERE id = 'catalog';

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]
WHERE id = 'quote-files';
