"use client";

import { useEffect, useState } from "react";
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
        toast("La transacción venció antes de llegar a la red (firma lenta o red congestionada). Te pediremos firmar de nuevo.", {
          kind: "info",
        });
        const again = Date.now();
        setStartedAt(again);
        setNow(again);
        await fn();
      }
    } catch (err) {
      toast(txErrorMessage(err), { kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  return { busy, elapsed, run };
}

/** Texto de estado mientras se espera la firma. */
export function signHint(elapsed: number) {
  if (elapsed < 2) return "Abriendo Phantom…";
  if (elapsed < SIGN_WINDOW_S - 20) return `Aprueba en Phantom… ${elapsed} s`;
  if (elapsed < SIGN_WINDOW_S) return `Aprueba pronto: la transacción vence en ~${SIGN_WINDOW_S - elapsed} s`;
  return `Confirmando en la red… ${elapsed} s (si vence, te pediremos firmar otra vez)`;
}
