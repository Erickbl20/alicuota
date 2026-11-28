"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/i18n/client";
import type { Lang } from "@/i18n/shared";
import { txErrorMessage } from "./program";

type Toast = (text: string, opts?: { kind?: "ok" | "error" | "info"; signature?: string }) => void;

/** La transaccion vencio o un nodo de devnet no vio su blockhash: se puede firmar de nuevo. */
export function isExpiredError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /blockhash not found|block height exceeded|has expired|TransactionExpired/i.test(msg);
}

/** Segundos aproximados de validez de una transaccion en Solana antes de vencer. */
export const SIGN_WINDOW_S = 60;

/**
 * Ejecuta acciones que piden firma en Phantom:
 * - expone `busy` y `elapsed` (segundos esperando) para mostrar un contador al usuario;
 * - si la red rechaza por tiempo, avisa y repite una vez con una transaccion nueva.
 */
export function useTxRunner(toast: Toast) {
  const { lang, tr } = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [busy]);

  const elapsed = busy && now > startedAt ? Math.floor((now - startedAt) / 1000) : 0;

  async function run(label: string, fn: () => Promise<void>) {
    const start = Date.now();
    setStartedAt(start);
    setNow(start);
    setBusy(label);
    try {
      try {
        await fn();
      } catch (err) {
        if (!isExpiredError(err)) throw err;
        toast(
          tr(
            "La transacción venció antes de llegar a la red (firma lenta o red congestionada). Te pediremos firmar de nuevo.",
            "The transaction expired before reaching the network (slow signing or congested network). We'll ask you to sign again.",
          ),
          {
            kind: "info",
          },
        );
        const again = Date.now();
        setStartedAt(again);
        setNow(again);
        await fn();
      }
    } catch (err) {
      toast(txErrorMessage(err, "Error", lang), { kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  return { busy, elapsed, run };
}

/** Texto de estado mientras se espera la firma. */
export function signHint(elapsed: number, lang: Lang = "es") {
  const en = lang === "en";
  if (elapsed < 2) return en ? "Opening Phantom…" : "Abriendo Phantom…";
  if (elapsed < SIGN_WINDOW_S - 20) return en ? `Approve in Phantom… ${elapsed} s` : `Aprueba en Phantom… ${elapsed} s`;
  if (elapsed < SIGN_WINDOW_S)
    return en
      ? `Approve soon: the transaction expires in ~${SIGN_WINDOW_S - elapsed} s`
      : `Aprueba pronto: la transacción vence en ~${SIGN_WINDOW_S - elapsed} s`;
  return en
    ? `Confirming on the network… ${elapsed} s (if it expires, we'll ask you to sign again)`
    : `Confirmando en la red… ${elapsed} s (si vence, te pediremos firmar otra vez)`;
}
