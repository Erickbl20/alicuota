"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { useLang } from "@/i18n/client";
import { explorerTx } from "@/lib/config";

type Toast = { id: number; text: string; kind: "ok" | "error" | "info"; signature?: string };

type ToastFn = (text: string, opts?: { kind?: Toast["kind"]; signature?: string }) => void;

const ToastContext = createContext<ToastFn>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { tr } = useLang();

  const push = useCallback<ToastFn>((text, opts) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind: opts?.kind ?? "ok", signature: opts?.signature }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast-in pointer-events-auto w-full max-w-sm rounded-xl border px-4 py-3 text-sm shadow-lg ${
              t.kind === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : t.kind === "info"
                  ? "border-slate-200 bg-white text-slate-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <p>{t.text}</p>
            {t.signature && (
              <a
                className="mt-1 inline-block font-medium underline"
                href={explorerTx(t.signature)}
                target="_blank"
                rel="noreferrer"
              >
                {tr("Ver en Solana Explorer ↗", "View on Solana Explorer ↗")}
              </a>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
