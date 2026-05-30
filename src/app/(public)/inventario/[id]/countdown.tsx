"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function AuctionCountdown({ endsAt }: { endsAt: string }) {
  const [diff, setDiff] = useState(
    () => new Date(endsAt).getTime() - Date.now(),
  );

  useEffect(() => {
    const id = setInterval(() => {
      setDiff(new Date(endsAt).getTime() - Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  if (diff <= 0) {
    return (
      <div className="rounded-2xl border border-error-500/20 bg-error-50 px-4 py-3 text-sm font-semibold text-error-500">
        Subasta finalizada
      </div>
    );
  }

  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const units = [
    ...(d > 0 ? [{ value: d, label: "días" }] : []),
    { value: h, label: "hrs" },
    { value: m, label: "min" },
    { value: s, label: "seg" },
  ];

  return (
    <div
      className="rounded-2xl p-4"
      style={{
        background: "var(--color-warning-50)",
        border: "1px solid rgba(247, 144, 9, 0.25)",
      }}
    >
      <div className="mb-3 flex items-center gap-2">
        <Timer className="h-4 w-4 text-warning-600" />
        <p className="text-xs font-semibold text-warning-600">
          Subasta en curso — termina en
        </p>
      </div>
      <div className="flex items-end gap-1">
        {units.map((u, i) => (
          <div key={u.label} className="flex items-end gap-1">
            {i > 0 && (
              <span className="mb-4 text-lg font-light text-warning-500">
                :
              </span>
            )}
            <div className="text-center">
              <p className="tabular text-3xl font-bold leading-none text-warning-600">
                {pad(u.value)}
              </p>
              <p className="mt-1 text-xs text-warning-500">{u.label}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
