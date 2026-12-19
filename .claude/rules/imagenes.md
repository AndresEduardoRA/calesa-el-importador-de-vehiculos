---
paths:
  - 'src/lib/images/**'
  - 'src/features/**/*.client.ts'
  - 'src/features/**/*image*'
  - 'src/features/**/*document*'
  - 'supabase/functions/**'
---

# Imágenes y archivos subidos por el usuario

Todo upload va **desde el browser** (`bodySizeLimit` de server actions es 2 MB).

## Storage: nueve buckets

- **Públicos:** `avatars`, `catalog`, `office`, `dealer`, `web-articles`, `web-testimonials`.
- **Privados** (se sirven con `createSignedUrl()`): `quote-files`, `vehicle-files`, `catalog-files`.

El criterio no es «imagen o documento» sino a quién tiene que llegar: las fotos de catálogo son material de venta que se manda por
WhatsApp y pasa por el editor Konva de `share`, así que necesitan URL pública estable. Un DUI o un título escaneado es **evidencia** y
va privado.

`vehicle-files` lo comparten logística, repuestos y China: los objetos de repuestos viven bajo `parts/` y los de unidades China bajo
`china/`, y las políticas de `storage.objects` separan los tres por prefijo (`logistics.document.write` no toca `parts/` ni `china/`;
`parts.document.write` y `china.document.write` no tocan nada fuera del suyo). **Las políticas de logística están en producción**: un
prefijo nuevo se les agrega con `ALTER POLICY` y sólo insertando la condición, y que un documento de USA siga dando lo mismo con cada
rol se **mide** contra la base (`test/sql-parity/china-storage-probe.ts`), no se lee en la política.

Un volcado del schema `public` no lleva ni las **políticas** de `storage.objects` ni las **filas** de `storage.buckets`: por eso viven
en su propia migración (con los jobs de `pg_cron`; el bucket `dealer`, en la del catálogo dealer). Sin las filas, las políticas quedan
apuntando a buckets inexistentes y no se puede subir nada.

## Comprimir y subir

- **Comprimir** con `compressImage()` de `@/lib/images/compress` (WebP, 1280 px de lado mayor, calidad 0.72). Para **fotos**, **no**
  para documentos: comprimir un título escaneado destruye evidencia legal de forma irreversible. El avatar tiene su recorte cuadrado en
  `@/lib/supabase/avatar`.
- **Subir** con `uploadImageByHash()` de `@/lib/images/uploads`: nombra el objeto por hash de contenido (dedupe). Consecuencia: **dos
  registros pueden compartir un objeto**, así que borrar sin contar referencias antes rompe la ficha del otro.

## Las cuatro capas contra archivos huérfanos

Referencia para cualquier upload nuevo (el catálogo Oficina implementa las cuatro; ver `features/catalogo`).

1. **Commit diferido** — los `File` viven en el estado del cliente y se suben al confirmar. Cancelar no deja nada en el bucket, y por
   eso no hace falta un TTL sobre no-confirmados.
2. **Rollback** — si la fila falla tras subir, `remove([path])`.
3. **Refcount al reemplazar o quitar** — borrar el objeto sólo si ninguna fila lo referencia. **Quién cuenta es la BD, no la action**:
   `storage_object_refcount(bucket, path)` (`SECURITY DEFINER`) es el mapa único y lo usan los `cleanupOrphan*Objects` y la purga de la
   papelera. No volver a contar con un `.eq('url', …)` local: ataría el refcount a la policy de lectura. Una columna nueva que guarde un
   path entra sola al guardarraíl de `test/sql-parity` y hay que clasificarla en `STORAGE_REFERENCE_COLUMNS`.
4. **Cascada al borrar el registro** — para lo que va a la papelera vive en la purga (`_trash_purge_one`): en la transacción que borra
   las filas se encola en `storage_gc_queue` cada objeto, y `supabase/functions/trash-storage-gc` recuenta y borra por la API después.
   Los objetos **no se borran por SQL** (`delete from storage.objects` deja el archivo en el backend, huérfano y facturado). Para lo que
   no va a la papelera, leer las URLs **antes** del `DELETE` (los FK de imágenes son `ON DELETE CASCADE`) y pasarlas por el refcount
   después.

Red de seguridad: `supabase/functions/avatar-gc` (barrido con gracia de 24 h). `vehicle_documents` es borrado **suave** y a propósito
no toca Storage (un objeto puede estar compartido por N filas).
