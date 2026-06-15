"use client";

import { cn } from "@/lib/utils";
import { Card, Field } from "@/components/ui";

function InlineError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>;
}

interface Props {
  defaults?: Partial<{
    price: string;
    buy_now_price: string;
    estimated_retail_value: string;
    auction_date: string;
    auction_end_at: string;
    title_code: string;
    run_and_drive: string;
    auction_note: string;
  }>;
  fieldErrors?: Record<string, string>;
  onClearError?: (key: string) => void;
  showTimezoneNote?: boolean;
  warnedFields?: Set<string>;
  onClearWarn?: (key: string) => void;
}

export function VehicleAuctionCard({
  defaults = {},
  fieldErrors = {},
  onClearError,
  showTimezoneNote = false,
  warnedFields,
  onClearWarn,
}: Props) {
  const err = (key: string) => fieldErrors[key];
  const errCls = (key: string) =>
    cn(
      "input",
      fieldErrors[key]
        ? "border-(--color-rust)"
        : warnedFields?.has(key)
          ? "border-orange-400 dark:border-orange-600"
          : "",
    );
  const selectWarnCls = (key: string) =>
    cn(
      "select",
      warnedFields?.has(key) ? "border-orange-400 dark:border-orange-600" : "",
    );
  const clearOn = (key: string) => () => {
    onClearError?.(key);
    onClearWarn?.(key);
  };

  return (
    <Card className="p-6">
      <h2 className="mb-4 font-semibold">Subasta</h2>
      {/* price / buy_now_price / estimated_retail_value — saved from scrape, not shown */}
      <input type="hidden" name="price" defaultValue={defaults.price ?? ""} />
      <input type="hidden" name="buy_now_price" defaultValue={defaults.buy_now_price ?? ""} />
      <input type="hidden" name="estimated_retail_value" defaultValue={defaults.estimated_retail_value ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha de subasta">
          <input
            name="auction_date"
            type="date"
            defaultValue={defaults.auction_date}
            className={errCls("auction_date")}
            onChange={clearOn("auction_date")}
          />
          <InlineError message={err("auction_date")} />
          {showTimezoneNote && defaults.auction_date && (
            <p className="mt-1 text-xs text-(--color-text-muted)">
              Hora convertida de EE.UU. a hora boliviana (UTC-4).
            </p>
          )}
        </Field>
        <Field
          label="Fin de subasta (fecha y hora)"
          hint="El sistema procesa el fin automáticamente."
        >
          <input
            name="auction_end_at"
            type="datetime-local"
            defaultValue={defaults.auction_end_at}
            className={errCls("auction_end_at")}
            onChange={clearOn("auction_end_at")}
          />
          <InlineError message={err("auction_end_at")} />
          {showTimezoneNote && defaults.auction_end_at && (
            <p className="mt-1 text-xs text-(--color-text-muted)">
              Hora convertida de EE.UU. a hora boliviana (UTC-4).
            </p>
          )}
        </Field>
        <Field label="Código de título">
          <input
            name="title_code"
            defaultValue={defaults.title_code}
            placeholder="SC, CERT OF TITLE…"
            className={errCls("title_code")}
            onChange={clearOn("title_code")}
          />
        </Field>
        <Field label="Run &amp; Drive">
          <select
            name="run_and_drive"
            defaultValue={defaults.run_and_drive ?? ""}
            className={selectWarnCls("run_and_drive")}
            onChange={clearOn("run_and_drive")}
          >
            <option value="">—</option>
            <option value="true">Sí</option>
            <option value="false">No</option>
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Nota de subasta">
            <textarea
              name="auction_note"
              rows={2}
              defaultValue={defaults.auction_note}
              className="textarea"
            />
          </Field>
        </div>
      </div>
    </Card>
  );
}
