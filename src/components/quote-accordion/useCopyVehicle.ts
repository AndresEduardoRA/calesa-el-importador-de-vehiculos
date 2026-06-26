"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { toast } from "sonner";
import { toPng } from "html-to-image";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import { buildVehicleText } from "./share";
import type { CopyMode } from "./types";

export function useCopyVehicle(quote: QuoteWithLinks) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [copyMode, setCopyMode] = useState<CopyMode>(null);
  const [copying, setCopying] = useState(false);
  const [renderForCopy, setRenderForCopy] = useState(false);

  useEffect(() => {
    fetch("/img/logo-text.png")
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => setLogoBase64(reader.result as string);
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
  }, []);

  const copyImg = useCallback(() => {
    if (copying) return;
    setCopying(true);
    setCopyMode("img");
    setRenderForCopy(true);
  }, [copying]);

  const copyTxt = useCallback(async () => {
    if (copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(buildVehicleText(quote));
      toast.success("Texto copiado");
    } catch {
      toast.error("No se pudo copiar el texto");
    } finally {
      setCopying(false);
    }
  }, [copying, quote]);

  useEffect(() => {
    if (!renderForCopy) return;
    let raf2: number;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(async () => {
        const node = exportRef.current;
        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          setRenderForCopy(false);
          setCopying(false);
          setCopyMode(null);
          return;
        }
        try {
          const dataUrl = await toPng(node, {
            cacheBust: true,
            pixelRatio: 2,
            width: node.scrollWidth,
            height: node.scrollHeight,
          });
          const pngResp = await fetch(dataUrl);
          const pngBlob = await pngResp.blob();

          if (typeof ClipboardItem === "undefined") {
            toast.error("Tu navegador no soporta copiar imágenes");
            return;
          }

          if (copyMode === "both") {
            const textBlob = new Blob([buildVehicleText(quote)], {
              type: "text/plain",
            });
            try {
              await navigator.clipboard.write([
                new ClipboardItem({
                  "image/png": pngBlob,
                  "text/plain": textBlob,
                }),
              ]);
            } catch {
              // Fallback: write only image if multi-type fails
              await navigator.clipboard.write([
                new ClipboardItem({ "image/png": pngBlob }),
              ]);
            }
            toast.success(
              "Imagen y texto copiados — pega la imagen primero, luego el texto",
            );
          } else {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": pngBlob }),
            ]);
            toast.success("Imagen copiada");
          }
        } catch {
          toast.error("No se pudo copiar");
        } finally {
          setRenderForCopy(false);
          setCopying(false);
          setCopyMode(null);
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderForCopy, copyMode]);

  return {
    exportRef,
    logoBase64,
    copying,
    renderForCopy,
    copyImg,
    copyTxt,
  };
}
