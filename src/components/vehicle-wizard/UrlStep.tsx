"use client";

import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";

export function UrlStep({
  urlInput,
  urlError,
  onChange,
  onSubmit,
  onSkip,
}: {
  urlInput: string;
  urlError: string | null;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onSkip: () => void;
}) {
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card className="p-6">
        <h2 className="mb-1 font-semibold">URL del lote en Copart o IAAI</h2>
        <p className="mb-4 text-sm text-(--color-ink-soft)">
          Pega la URL del vehículo en Copart o IAAI para importar sus datos
          automáticamente.
        </p>
        <Field label="URL">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => onChange(e.target.value)}
            className={cn("input", urlError && "border-(--color-rust)")}
            placeholder="https://www.copart.com/lot/… o https://www.iaai.com/…"
            autoFocus
          />
        </Field>
        {urlError && (
          <p className="mt-2 text-sm text-(--color-rust)">{urlError}</p>
        )}
      </Card>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onSkip} className="btn btn-ghost">
          Ingresar datos manualmente
        </button>
        <button type="submit" className="btn btn-copper">
          Importar datos
        </button>
      </div>
    </form>
  );
}
