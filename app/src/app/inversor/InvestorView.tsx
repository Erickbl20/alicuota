"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { DEMO_MODE, explorerAddress } from "@/lib/config";
import { fromUnits, toUnits, usdc } from "@/lib/format";
import { mockPool } from "@/lib/mock";
import { fetchPool, fundPool, usdcBalance } from "@/lib/program";
import type { PoolData } from "@/lib/types";
import InvestorStores from "./InvestorStores";

export default function InvestorView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const [pool, setPool] = useState<PoolData | null>(DEMO_MODE ? mockPool : null);
  const [balance, setBalance] = useState<number | null>(DEMO_MODE ? 5_000_000_000 : null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (DEMO_MODE) return;
    try {
      setPool(await fetchPool(connection));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el fondo");
    }
    if (wallet) setBalance(await usdcBalance(connection, wallet.publicKey));
  }, [connection, wallet]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  const value = Number(amount);
  const units = Number.isFinite(value) && value > 0 ? toUnits(value) : BigInt(0);
  const insufficient = balance !== null && units > BigInt(balance);

  async function onDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!units) return;
    setBusy(true);
    try {
      if (DEMO_MODE) {
        await new Promise((r) => setTimeout(r, 700));
        const u = Number(units);
        setPool((p) => p && { ...p, totalDeposited: p.totalDeposited + u, vaultBalance: p.vaultBalance + u });
        setBalance((b) => (b ?? 0) - u);
        toast(`Depósito simulado de ${usdc(u)} al fondo.`);
      } else {
        if (!wallet) throw new Error("Conecta tu wallet");
        const sig = await fundPool(connection, wallet, units);
        toast(`Depositaste ${usdc(Number(units))} al fondo.`, { signature: sig });
        await load();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al depositar", { kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  const utilization = pool && pool.totalDeposited > 0 ? (pool.totalDeployed / pool.totalDeposited) * 100 : 0;

  return (
    <>
      <PageTitle
        title="Fondo de inversores"
        subtitle="Aportas USDC; el fondo presta a tiendas con ventas verificadas y cobra una alícuota de cada venta."
      />

      {error && (
        <div className="mb-6">
          <Notice kind="error">{error}</Notice>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total depositado" value={pool ? usdc(pool.totalDeposited) : "—"} />
        <Stat
          label="Total prestado"
          value={pool ? usdc(pool.totalDeployed) : "—"}
          hint={pool ? `${utilization.toFixed(1)} % del fondo` : undefined}
        />
        <Stat label="Total cobrado" value={pool ? usdc(pool.totalCollected) : "—"} hint="Alícuotas de ventas verificadas" />
        <Stat label="Líneas activas" value={pool ? pool.activeAdvances : "—"} />
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold text-slate-900">Depositar USDC</h2>
          <p className="mt-1 text-sm text-slate-600">
            Tu saldo: {balance === null ? "conecta tu wallet" : usdc(balance)}
          </p>
          <form onSubmit={onDeposit} className="mt-4 space-y-3">
            <label className="block text-sm text-slate-700" htmlFor="monto">
              Monto en USDC
            </label>
            <input
              id="monto"
              className={inputClass}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            {!DEMO_MODE && wallet && balance === 0 && (
              <Notice kind="warn">
                Tu wallet no tiene USDC de devnet. Pide USDC de prueba al equipo de Alícuota (es un
                token de prueba propio, no el USDC real).
              </Notice>
            )}
            {insufficient && balance !== 0 && <Notice kind="warn">El monto supera tu saldo.</Notice>}
            <button
              className={buttonClass + " w-full"}
              disabled={busy || !units || insufficient || (!DEMO_MODE && !wallet)}
            >
              {busy ? "Enviando…" : !DEMO_MODE && !wallet ? "Conecta tu wallet" : "Depositar"}
            </button>
          </form>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Cómo rinde tu aporte</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>• Cada retiro de una tienda paga una comisión al fondo (5 % en la demo).</li>
            <li>• La devolución llega sola: un porcentaje de cada pago verificado en Mercado Pago.</li>
            <li>• Cada pago tiene un recibo en la cadena; un mismo pago no se puede contar dos veces.</li>
          </ul>
          {pool && (
            <p className="mt-4 text-sm text-slate-600">
              Saldo en bóveda: <span className="font-medium text-slate-900">{fromUnits(pool.vaultBalance).toLocaleString("es-PE")} USDC</span>
              {!DEMO_MODE && (
                <>
                  {" · "}
                  <a className="text-teal-800 underline" href={explorerAddress(pool.address)} target="_blank" rel="noreferrer">
                    Ver fondo en Explorer ↗
                  </a>
                </>
              )}
            </p>
          )}
        </Card>
      </div>

      {!DEMO_MODE && <InvestorStores />}
    </>
  );
}
