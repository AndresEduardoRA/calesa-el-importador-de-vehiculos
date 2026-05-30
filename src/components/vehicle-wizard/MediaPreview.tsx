"use client";

import { useState, useEffect } from "react";

function isVideoUrl(url: string): boolean {
  try {
    return /\.(mp4|webm|ogg|mov|avi)(\?.*)?$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function isValidHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function MediaPreview({ url }: { url: string }) {
  const [loadError, setLoadError] = useState(false);

  // Reset error whenever the URL changes
  useEffect(() => {
    setLoadError(false);
  }, [url]);

  if (!url || !isValidHttps(url) || loadError) return null;

  const wrapper =
    "mt-3 overflow-hidden rounded border border-[var(--color-line)] bg-[var(--color-surface-2)]";

  if (isVideoUrl(url)) {
    return (
      <div className={wrapper}>
        <video
          src={url}
          controls
          className="max-h-64 w-full object-contain"
          onError={() => setLoadError(true)}
        />
      </div>
    );
  }

  return (
    <div className={wrapper}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="Vista previa"
        className="max-h-64 w-full object-contain"
        onError={() => setLoadError(true)}
      />
    </div>
  );
}
