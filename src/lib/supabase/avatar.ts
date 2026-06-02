import { createClient } from "@/lib/supabase/client"; // tu browser client

const BUCKET = "avatars";

export async function resizeToWebp(
  file: File,
  size = 512,
  quality = 0.82,
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close?.();

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error("No se pudo procesar la imagen")),
      "image/webp",
      quality,
    ),
  );
}

// Ruta determinística -> upsert sobrescribe, nunca acumula huérfanos
export async function uploadAvatar(
  blob: Blob,
  userId: string,
): Promise<string> {
  const supabase = createClient();
  const path = `${userId}/avatar`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: true,
    contentType: "image/webp",
    cacheControl: "3600",
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}
