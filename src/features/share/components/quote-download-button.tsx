"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2 } from "lucide-react";
import { toPng } from "html-to-image";
import { QuoteExportCard } from "@/features/cotizaciones/usa/components/quote/client-quote-result-image";
import type { QuoteExportData } from "@/features/cotizaciones/usa/components/quote/client-quote-result-image";

export type { QuoteExportData };

/**
 * Renders a download button that captures a React component as a PNG.
 *
 * Pass a custom `template` to use a different visual design for the export:
 *   <QuoteDownloadButton data={d} template={MyCustomCard} />
 */
export function QuoteDownloadButton({
  data,
  template: Template = QuoteExportCard,
}: {
  data: QuoteExportData;
  template?: React.ComponentType<{ data: QuoteExportData }>;
}) {
  const [showPortal, setShowPortal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/img/logo-text.png")
      .then((r) => r.blob()
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => setLogoBase64(reader.result as string);
        reader.readAsDataURL(blob);
      }));
  }, []);

  const handleClick = useCallback(() => {
    if (busy) return;
    setShowPortal(true);
  }, [busy]);

  useEffect(() => {
    if (!showPortal) return;

    // Two rAFs: first ensures React has committed the portal to the DOM,
    // second ensures the browser has laid out and painted the node.
    let raf1: number;
    let raf2: number;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const node = exportRef.current;
        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          setShowPortal(false);
          return;
        }

        setBusy(true);

        const link = document.createElement("a");
        link.download = `cotizacion-${data.quoteId.slice(0, 8)}.png`;
        link.style.display = "none";
        document.body.appendChild(link);

        toPng(node, {
          cacheBust: true,
          pixelRatio: 2,
          width: node.scrollWidth,
          height: node.scrollHeight,
        })
          .then((dataUrl) => {
            link.href = dataUrl;
            link.click();
          })
          .catch(() => {
            /* silently ignore — user can retry */
          })
          .finally(() => {
            document.body.removeChild(link);
            setBusy(false);
            setShowPortal(false);
          });
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [showPortal, data.quoteId]);

  return (
    <>
      <button
        onClick={handleClick}
        disabled={busy}
        className="btn btn-ghost btn-md"
        title="Descargar cotización como imagen"
        aria-label="Descargar cotización"
      >
        {busy ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Download size={15} />
        )}
      </button>

      {showPortal &&
        typeof document !== "undefined" &&
        createPortal(
          /*
           * Positioned far off-screen (not visibility:hidden) so the browser
           * fully lays out and paints the element. html-to-image reads
           * computed styles — visibility:hidden on a parent propagates to
           * children and produces a blank PNG.
           */
          <div
            aria-hidden="true"
            style={{
              position: "fixed",
              top: 0,
              left: -10000,
              pointerEvents: "none",
              zIndex: -1,
            }}
          >
            <div ref={exportRef}>
              <Template data={{ ...data, logoUrl: logoBase64 }} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
