"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { DEMO_MODE, FX_PEN_USD, explorerAddress } from "@/lib/config";
import { callFunction } from "@/lib/data";
import { fromUnits, pen, toUnits, usdc } from "@/lib/format";
import { mockPool } from "@/lib/mock";
import { depositShares, fetchPool, sharesBalance, usdcBalance, withdrawShares } from "@/lib/program";
import { sharePrice, type PoolData } from "@/lib/types";
import { useSolPrice } from "@/lib/useSolPrice";
import InvestorStores from "./InvestorStores";

/** "≈ 1.42 SOL · ≈ S/ 375.00" para un monto en USDC. */
function Equivalents({ amountUsdc, solPrice }: { amountUsdc: number; solPrice: number | null }) {
  if (!(amountUsdc > 0)) return null;
  return (
    <p className="text-xs text-slate-500">
      ≈ {solPrice ? `${(amountUsdc / solPrice).toLocaleString("es-PE", { maximumFractionDigits: 4 })} SOL` : "… SOL"} ·
      ≈ {pen(amountUsdc * FX_PEN_USD)}
    </p>
  );
}

function toUnitsNumber(v: number) {
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1_000_000) : 0;
}

export default function InvestorView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const solPrice = useSolPrice();
  const [pool, setPool] = useState<PoolData | null>(DEMO_MODE ? mockPool : null);
  const [balance, setBalance] = useState<number | null>(DEMO_MODE ? 5_000_000_000 : null);
  const [shares, setShares] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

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
        usdcBalance(connection, wallet.publicKey),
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

  const price = pool ? sharePrice(pool) : 1;
  const positionValue = Math.floor(shares * price); // unidades base de USDC
  const liquidity = pool?.vaultBalance ?? 0;
  const maxWithdraw = Math.min(positionValue, liquidity);
  const sharesReady = Boolean(pool && pool.shareSupply > 0);

  const depositValue = Number(amount);
  const depositUnits = Number.isFinite(depositValue) && depositValue > 0 ? toUnits(depositValue) : BigInt(0);
  const insufficient = balance !== null && depositUnits > BigInt(balance);
  const withdrawValue = Number(withdrawAmount);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error", { kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  const onFaucet = () =>
    run("faucet", async () => {
      if (!wallet) throw new Error("Conecta tu wallet");
      const r = await callFunction<{ amount_usdc: number; sol_sent: number; signature: string }>("faucet-usdc", {
        wallet: wallet.publicKey.toBase58(),
      });
      toast(`Recibiste ${r.amount_usdc} USDC de prueba${r.sol_sent ? ` y ${r.sol_sent} SOL para comisiones` : ""}.`, {
        signature: r.signature,
      });
      await load();
    });

  const onDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositUnits) return;
    run("deposit", async () => {
      if (DEMO_MODE) {
        toast(`Depósito simulado de ${usdc(Number(depositUnits))}.`);
        return;
      }
      if (!wallet) throw new Error("Conecta tu wallet");
      const sig = await depositShares(connection, wallet, depositUnits);
      toast(`Invertiste ${usdc(Number(depositUnits))} en el fondo.`, { signature: sig });
      await load();
    });
  };

  const onWithdraw = (all: boolean) =>
    run("withdraw", async () => {
      if (!wallet || !pool) throw new Error("Conecta tu wallet");
      // Participaciones a quemar: todas si alcanza la liquidez, o las equivalentes al monto pedido.
      const target = all ? maxWithdraw : Math.min(toUnitsNumber(withdrawValue), maxWithdraw);
      const burn = all && maxWithdraw >= positionValue ? shares : Math.floor(target / price);
      if (burn <= 0) throw new Error("Monto demasiado chico");
      const sig = await withdrawShares(connection, wallet, BigInt(burn));
      toast(`Retiraste ≈ ${usdc(Math.floor(burn * price))} del fondo.`, { signature: sig });
      setWithdrawAmount("");
      await load();
    });

  return (
    <>
      <PageTitle
        title="Fondo de inversores"
        subtitle="Inviertes USDC en un fondo común que presta a tiendas con ventas verificadas. Cada venta devuelve capital y comisiones, y tu participación sube de valor."
      />

      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valor del fondo" value={pool ? usdc(pool.nav) : "—"} hint="Liquidez + lo que las tiendas deben" />
        <Stat label="Liquidez disponible" value={pool ? usdc(pool.vaultBalance) : "—"} hint="Lo que se puede retirar hoy" />
        <Stat
          label="Por cobrar a tiendas"
          value={pool ? usdc(Math.max(0, pool.totalDeployed - pool.totalCollected)) : "—"}
          hint={pool ? `Colocado ${usdc(pool.totalDeployed)} (capital + comisión) · cobrado ${usdc(pool.totalCollected)}` : undefined}
        />
        <Stat
          label="Valor por participación"
          value={pool ? `${price.toLocaleString("es-PE", { minimumFractionDigits: 4, maximumFractionDigits: 4 })} USDC` : "—"}
          hint={pool && price > 1 ? `+${((price - 1) * 100).toFixed(2)}% desde 1,0000` : "Empezó en 1,0000"}
        />
      </div>

      {!DEMO_MODE && pool && !sharesReady && (
        <div className="mt-4"><Notice kind="warn">El token de participación del fondo aún no está activo.</Notice></div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card>
          <h2 className="font-semibold text-slate-900">Tu inversión</h2>
          {!wallet && !DEMO_MODE ? (
            <p className="mt-2 text-sm text-slate-600">Conecta tu wallet (Phantom en devnet) para invertir.</p>
          ) : (
            <>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{usdc(positionValue)}</p>
              <Equivalents amountUsdc={fromUnits(positionValue)} solPrice={solPrice} />
              <p className="mt-2 text-xs text-slate-500">
                {fromUnits(shares).toLocaleString("es-PE", { maximumFractionDigits: 6 })} participaciones del fondo (token visible en Phantom)
              </p>
              <p className="mt-3 text-sm text-slate-600">
                Saldo en tu wallet: <b>{balance === null ? "—" : usdc(balance)}</b>
              </p>
              <button
                className={buttonClass + " mt-3 w-full bg-slate-800 hover:bg-slate-900"}
                onClick={onFaucet}
                disabled={busy !== null || !wallet}
              >
                {busy === "faucet" ? "Enviando…" : "Pedir 500 USDC de prueba"}
              </button>
              <p className="mt-1 text-xs text-slate-500">Token de prueba de devnet, sin valor real. Una vez cada 24 h.</p>
            </>
          )}
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Invertir</h2>
          <form onSubmit={onDeposit} className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="monto">Monto en USDC</label>
            <input id="monto" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Equivalents amountUsdc={depositValue} solPrice={solPrice} />
            {depositUnits > 0 && pool && (
              <p className="text-xs text-slate-500">
                Recibes ≈ {(depositValue / price).toLocaleString("es-PE", { maximumFractionDigits: 4 })} participaciones
              </p>
            )}
            {!DEMO_MODE && wallet && balance === 0 && (
              <Notice kind="warn">No tienes USDC de prueba: usa “Pedir 500 USDC de prueba”.</Notice>
            )}
            {insufficient && balance !== 0 && <Notice kind="warn">El monto supera tu saldo.</Notice>}
            <button
              className={buttonClass + " w-full"}
              disabled={busy !== null || !depositUnits || insufficient || (!DEMO_MODE && (!wallet || !sharesReady))}
            >
              {busy === "deposit" ? "Firmando…" : !DEMO_MODE && !wallet ? "Conecta tu wallet" : "Invertir"}
            </button>
            <p className="text-xs text-slate-500">
              El fondo opera en USDC (dólar digital estable). SOL solo paga las comisiones de la red; la equivalencia en SOL es referencial (precio de CoinGecko).
            </p>
          </form>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Retirar</h2>
          <p className="mt-1 text-sm text-slate-600">
            Puedes retirar hasta <b>{usdc(maxWithdraw)}</b>
            {positionValue > liquidity && " (limitado por la liquidez: el resto está prestado a tiendas y vuelve con sus ventas)"}.
          </p>
          <div className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="retiro">Monto en USDC</label>
            <input
              id="retiro"
              className={inputClass}
              inputMode="decimal"
              placeholder="0,00"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
            />
            <Equivalents amountUsdc={withdrawValue} solPrice={solPrice} />
            <div className="flex gap-2">
              <button
                className={buttonClass + " flex-1"}
                onClick={() => onWithdraw(false)}
                disabled={busy !== null || !wallet || !(withdrawValue > 0) || toUnitsNumber(withdrawValue) > maxWithdraw}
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
          </div>
          {pool && !DEMO_MODE && (
            <p className="mt-4 text-xs text-slate-500">
              <a className="underline" href={explorerAddress(pool.address)} target="_blank" rel="noreferrer">
                Fondo en Explorer ↗
              </a>
            </p>
          )}
        </Card>
      </div>

      {!DEMO_MODE && <InvestorStores />}
    </>
  );
}
