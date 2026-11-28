"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { DEMO_MODE, FAUCET_URL, USD_PER_SOL, explorerAddress } from "@/lib/config";
import { fromUnits, sol, symbolic, toUnits } from "@/lib/format";
import { mockPool } from "@/lib/mock";
import { depositShares, fetchPool, sharesBalance, solBalance, withdrawShares } from "@/lib/program";
import { signHint, useTxRunner } from "@/lib/useTx";
import { sharePrice, type PoolData } from "@/lib/types";
import InvestorStores from "./InvestorStores";

/** SOL que dejamos en la wallet para comisiones y la renta temporal de wSOL. */
const FEE_RESERVE = 10_000_000; // 0,01 SOL

function toLamports(v: number) {
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1e9) : 0;
}

function Symbolic({ solAmount }: { solAmount: number }) {
  if (!(solAmount > 0)) return null;
  return <p className="text-xs text-slate-500">{symbolic(solAmount)} (simbólico)</p>;
}

export default function InvestorView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const [pool, setPool] = useState<PoolData | null>(DEMO_MODE ? mockPool : null);
  const [balance, setBalance] = useState<number | null>(null);
  const [shares, setShares] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("1");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const { busy, elapsed, run } = useTxRunner(toast);

  const load = useCallback(async () => {
    if (DEMO_MODE) return;
    try {
      setPool(await fetchPool(connection));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el fondo");
    }
    if (wallet) {
      const [b, s] = await Promise.all([
        solBalance(connection, wallet.publicKey),
        sharesBalance(connection, wallet.publicKey),
      ]);
      setBalance(b);
      setShares(s);
    }
  }, [connection, wallet]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  // Precio en lamports por unidad base de participacion; 1 participacion = 1e6 unidades (como en Phantom).
  const price = pool ? sharePrice(pool) : 0.001;
  const pricePerShareSol = (price * 1e6) / 1e9;
  const positionValue = Math.floor(shares * price); // lamports
  const liquidity = pool?.vaultBalance ?? 0;
  const maxWithdraw = Math.min(positionValue, liquidity);
  const sharesReady = Boolean(pool && pool.shareSupply > 0);

  const depositValue = Number(amount);
  const depositLamports = toLamports(depositValue);
  const spendable = Math.max(0, (balance ?? 0) - FEE_RESERVE);
  const insufficient = balance !== null && depositLamports > spendable;
  const withdrawValue = Number(withdrawAmount);

  const onDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositLamports) return;
    run("deposit", async () => {
      if (!wallet) throw new Error("Conecta tu wallet");
      const sig = await depositShares(connection, wallet, toUnits(depositValue));
      toast(`Invertiste ${sol(depositLamports)} en el fondo.`, { signature: sig });
      await load();
    });
  };

  const onWithdraw = (all: boolean) =>
    run("withdraw", async () => {
      if (!wallet || !pool) throw new Error("Conecta tu wallet");
      const target = all ? maxWithdraw : Math.min(toLamports(withdrawValue), maxWithdraw);
      const burn = all && maxWithdraw >= positionValue ? shares : Math.floor(target / price);
      if (burn <= 0) throw new Error("Monto demasiado chico");
      const sig = await withdrawShares(connection, wallet, BigInt(burn));
      toast(`Retiraste ≈ ${sol(Math.floor(burn * price))} a tu wallet.`, { signature: sig });
      setWithdrawAmount("");
      await load();
    });

  return (
    <>
      <PageTitle
        title="Fondo de inversores"
        subtitle="Inviertes SOL en un fondo común que presta a tiendas con ventas verificadas. Cada venta devuelve capital y comisiones, y tu participación sube de valor."
      />
      <p className="-mt-4 mb-6 text-xs text-slate-500">
        Tasa simbólica de la demo: 1 SOL = US$ {USD_PER_SOL} · S/ 3,75 por dólar. El SOL de devnet no tiene valor real.
      </p>

      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valor del fondo" value={pool ? sol(pool.nav) : "—"} hint={pool ? `${symbolic(fromUnits(pool.nav))} (simbólico)` : undefined} />
        <Stat label="Liquidez disponible" value={pool ? sol(pool.vaultBalance) : "—"} hint="Lo que se puede retirar hoy" />
        <Stat
          label="Por cobrar a tiendas"
          value={pool ? sol(Math.max(0, pool.totalDeployed - pool.totalCollected)) : "—"}
          hint={pool ? `Colocado ${sol(pool.totalDeployed)} (capital + comisión) · cobrado ${sol(pool.totalCollected)}` : undefined}
        />
        <Stat
          label="Valor por participación"
          value={pool ? `${pricePerShareSol.toLocaleString("es-PE", { minimumFractionDigits: 6, maximumFractionDigits: 6 })} SOL` : "—"}
          hint={pool && pricePerShareSol > 0.001 ? `+${((pricePerShareSol / 0.001 - 1) * 100).toFixed(3)}% desde 0,001` : "Empezó en 0,001 SOL"}
        />
      </div>

      {!DEMO_MODE && pool && !sharesReady && (
        <div className="mt-4"><Notice kind="warn">El token de participación del fondo aún no está activo.</Notice></div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card>
          <h2 className="font-semibold text-slate-900">Tu inversión</h2>
          {!wallet ? (
            <p className="mt-2 text-sm text-slate-600">Conecta tu wallet (Phantom en devnet) para invertir.</p>
          ) : (
            <>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{sol(positionValue)}</p>
              <Symbolic solAmount={fromUnits(positionValue)} />
              <p className="mt-2 text-xs text-slate-500">
                {(shares / 1e6).toLocaleString("es-PE", { maximumFractionDigits: 3 })} participaciones (en Phantom aparece como “Token desconocido” con el mint Doj2…: es tu comprobante del fondo; 1 000 por SOL al inicio)
              </p>
              <p className="mt-3 text-sm text-slate-600">
                SOL en tu wallet: <b>{balance === null ? "—" : sol(balance)}</b>
              </p>
              <a
                href={FAUCET_URL}
                target="_blank"
                rel="noreferrer"
                className={buttonClass + " mt-3 w-full bg-slate-800 hover:bg-slate-900"}
              >
                Conseguir SOL de devnet ↗
              </a>
              <p className="mt-1 text-xs text-slate-500">faucet.solana.com → red Devnet → pega tu dirección.</p>
            </>
          )}
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Invertir</h2>
          <form onSubmit={onDeposit} className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="monto">Monto en SOL</label>
            <input id="monto" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Symbolic solAmount={depositValue} />
            {depositLamports > 0 && pool && (
              <p className="text-xs text-slate-500">
                Recibes ≈ {(depositLamports / price / 1e6).toLocaleString("es-PE", { maximumFractionDigits: 3 })} participaciones
              </p>
            )}
            {wallet && balance !== null && balance < FEE_RESERVE && (
              <Notice kind="warn">No tienes SOL de devnet: consíguelo en faucet.solana.com.</Notice>
            )}
            {insufficient && balance !== null && balance >= FEE_RESERVE && (
              <Notice kind="warn">Supera tu saldo (dejamos 0,01 SOL para comisiones).</Notice>
            )}
            <button className={buttonClass + " w-full"} disabled={busy !== null || !depositLamports || insufficient || !wallet || !sharesReady}>
              {busy === "deposit" ? "Firmando…" : !wallet ? "Conecta tu wallet" : "Invertir"}
            </button>
            {busy === "deposit" && <p className="text-xs font-medium text-amber-800">{signHint(elapsed)}</p>}
            <p className="text-xs text-slate-500">
              Tu SOL se envuelve como wSOL y entra al fondo en la misma transacción.
            </p>
          </form>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Retirar</h2>
          <p className="mt-1 text-sm text-slate-600">
            Puedes retirar hasta <b>{sol(maxWithdraw)}</b>
            {positionValue > liquidity && " (limitado por la liquidez: el resto está prestado a tiendas y vuelve con sus ventas)"}.
          </p>
          <div className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="retiro">Monto en SOL</label>
            <input
              id="retiro"
              className={inputClass}
              inputMode="decimal"
              placeholder="0,00"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
            />
            <Symbolic solAmount={withdrawValue} />
            <div className="flex gap-2">
              <button
                className={buttonClass + " flex-1"}
                onClick={() => onWithdraw(false)}
                disabled={busy !== null || !wallet || !(withdrawValue > 0) || toLamports(withdrawValue) > maxWithdraw}
              >
                {busy === "withdraw" ? "Firmando…" : "Retirar"}
              </button>
              <button
                className="rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                onClick={() => onWithdraw(true)}
                disabled={busy !== null || !wallet || maxWithdraw <= 0}
              >
                Todo
              </button>
            </div>
            {busy === "withdraw" && <p className="text-xs font-medium text-amber-800">{signHint(elapsed)}</p>}
            <p className="text-xs text-slate-500">Llega como SOL nativo a tu wallet (se desenvuelve en la misma transacción).</p>
          </div>
          {pool && !DEMO_MODE && (
            <p className="mt-4 text-xs text-slate-500">
              <a className="underline" href={explorerAddress(pool.address)} target="_blank" rel="noreferrer">Fondo en Explorer ↗</a>
            </p>
          )}
        </Card>
      </div>

      {!DEMO_MODE && <InvestorStores />}
    </>
  );
}
