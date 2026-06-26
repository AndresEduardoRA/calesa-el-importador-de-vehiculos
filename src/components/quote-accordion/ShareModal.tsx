"use client";

import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { toPng } from "html-to-image";
import {
  Image as ImageIcon,
  Loader2,
  Share2,
  Sparkles,
  Send,
  Download,
} from "lucide-react";
import { Modal } from "@/components/modal";
import { QuoteExportCard } from "@/components/quote-export-card";
import type { QuoteExportData } from "@/components/quote-export-card";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import { BRAND, NETWORK_ORDER, AI_CHIPS } from "./constants";
import { BrandGlyph } from "./parts";
import { buildVehicleText, formatForNetwork, buildShareUrl } from "./share";
import { useCopyVehicle } from "./useCopyVehicle";
import type { Network } from "./types";

export function ShareModal({
  open,
  onClose,
  quote,
  exportData,
  shareTitle,
  titleText,
}: {
  open: boolean;
  onClose: () => void;
  quote: QuoteWithLinks;
  exportData: QuoteExportData;
  shareTitle: string;
  titleText?: string;
}) {
  const [shareTab, setShareTab] = useState<"texto" | "imagen">("texto");
  // `baseText` = contenido canónico (limpio). `text` = lo que se ve/comparte.
  const [baseText, setBaseText] = useState(() => buildVehicleText(quote));
  const [text, setText] = useState(
    () =>
      formatForNetwork(buildVehicleText(quote), "whatsapp", {
        title: shareTitle,
      }).text,
  );
  const [activeNetwork, setActiveNetwork] = useState<Network>("whatsapp");
  const [emailSubject, setEmailSubject] = useState(`Cotización: ${shareTitle}`);
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const imageRef = useRef<HTMLDivElement>(null);

  const { exportRef, logoBase64, copying, renderForCopy, copyImg } =
    useCopyVehicle(quote);

  // Elegir red: SIEMPRE se formatea desde `baseText` (nunca desde `text`),
  // así alternar redes no acumula decoraciones.
  function selectNetwork(net: Network) {
    const r = formatForNetwork(baseText, net, { title: shareTitle });
    setActiveNetwork(net);
    setText(r.text);
    setEmailSubject(r.subject ?? `Cotización: ${shareTitle}`);
  }

  async function runAi(instruction: string) {
    const ins = instruction.trim();
    if (!ins || aiLoading) return;
    setAiLoading(true);
    try {
      const resp = await fetch("/api/share/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, instruction: ins }),
      });
      const data = (await resp.json()) as { text?: string; error?: string };
      if (!resp.ok || !data.text) {
        toast.error(data.error ?? "No se pudo reescribir el texto");
        return;
      }
      // IA: el resultado pasa a ser el nuevo baseText y el texto visible.
      setBaseText(data.text);
      setText(data.text);
      setAiInstruction("");
      toast.success("Texto actualizado");
    } catch {
      toast.error("Error al conectar con el asistente");
    } finally {
      setAiLoading(false);
    }
  }

  function handleShareTo() {
    const url = buildShareUrl(
      activeNetwork,
      text,
      quote.reference_url ?? "",
    );
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function handleDownloadImage() {
    const node = imageRef.current;
    if (!node || downloading) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: node.scrollWidth,
        height: node.scrollHeight,
      });
      const link = document.createElement("a");
      link.download = `${titleText ?? "cotizacion"}.png`;
      link.href = dataUrl;
      link.click();
    } catch {
      toast.error("No se pudo descargar la imagen");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Compartir"
        size="lg"
        noPadding
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Tabs */}
          <div className="flex shrink-0 border-b border-(--color-line)">
            {(["texto", "imagen"] as const).map((tk) => (
              <button
                key={tk}
                type="button"
                onClick={() => setShareTab(tk)}
                className={`flex-1 px-4 py-2.5 text-sm font-medium capitalize transition-colors ${
                  shareTab === tk
                    ? "border-b-2 border-(--color-copper) text-(--color-ink)"
                    : "text-(--color-ink-faint) hover:text-(--color-ink-soft)"
                }`}
              >
                {tk}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {shareTab === "texto" ? (
              <div className="space-y-4">
                {/* Network row */}
                <div className="flex flex-wrap gap-2">
                  {NETWORK_ORDER.map((net) => (
                    <button
                      key={net}
                      type="button"
                      onClick={() => selectNetwork(net)}
                      title={BRAND[net].label}
                      aria-label={BRAND[net].label}
                      className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                        activeNetwork === net
                          ? "border-(--color-copper) bg-(--color-copper)/10"
                          : "border-(--color-line) hover:bg-(--color-surface-2)"
                      }`}
                    >
                      <BrandGlyph
                        path={BRAND[net].path}
                        color={BRAND[net].color}
                      />
                    </button>
                  ))}
                </div>

                {/* Live editable preview */}
                <textarea
                  className="input min-h-45 w-full resize-y font-sans text-sm leading-relaxed"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />

                {/* AI assistant */}
                <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-(--color-ink-soft)">
                    <Sparkles size={13} /> Asistente IA
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="input flex-1 text-sm"
                      placeholder="Pídele un cambio…"
                      value={aiInstruction}
                      onChange={(e) => setAiInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          runAi(aiInstruction);
                        }
                      }}
                      disabled={aiLoading}
                    />
                    <button
                      type="button"
                      onClick={() => runAi(aiInstruction)}
                      disabled={aiLoading || !aiInstruction.trim()}
                      className="btn btn-primary btn-sm"
                    >
                      {aiLoading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {AI_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => runAi(chip)}
                        disabled={aiLoading}
                        className="rounded-full border border-(--color-line) px-2.5 py-1 text-xs transition-colors hover:bg-(--color-surface) disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Share button */}
                <button
                  type="button"
                  onClick={handleShareTo}
                  className="btn btn-primary btn-sm w-full"
                >
                  <Share2 size={14} /> Compartir en {BRAND[activeNetwork].label}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-lg border border-(--color-line)">
                  <div ref={imageRef} className="inline-block">
                    <QuoteExportCard
                      data={{ ...exportData, logoUrl: logoBase64 }}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={copyImg}
                    disabled={copying}
                    className="btn btn-primary btn-sm flex-1"
                  >
                    {copying ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <ImageIcon size={13} />
                    )}
                    Copiar al portapapeles
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    disabled={downloading}
                    className="btn btn-ghost btn-sm flex-1"
                  >
                    {downloading ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                    Descargar imagen
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Off-screen export card rendered for clipboard capture */}
      {renderForCopy &&
        typeof document !== "undefined" &&
        createPortal(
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
              <QuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
