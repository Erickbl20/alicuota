"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { MyActivity } from "@/components/MyActivity";
import { useToast } from "@/components/Toast";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { HowItWorks, Welcome } from "@/components/Welcome";
import { investorTotals, recordActivity, type ActivityRow } from "@/lib/activity";
import { DEMO_MODE, FAUCET_URL, USD_PER_SOL, explorerAddress } from "@/lib/config";
import { fromUnits, sol, symbolic, toUnits } from "@/lib/format";
import { mockPool } from "@/lib/mock";
import { depositShares, fetchPool, sharesBalance, solBalance, withdrawShares } from "@/lib/program";
import { sharePrice, type PoolData } from "@/lib/types";
import { signHint, useTxRunner } from "@/lib/useTx";
import { useLang } from "@/i18n/client";

/** SOL que dejamos en la wallet para comisiones y la renta temporal de wSOL. */
const FEE_RESERVE = 10_000_000; // 0,01 SOL

function toLamports(v: number) {
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1e9) : 0;
}

function Symbolic({ solAmount }: { solAmount: number }) {
  const { lang, tr } = useLang();
  if (!(solAmount > 0)) return null;
  return <p className="text-xs text-slate-500">{symbolic(solAmount, lang)} {tr("(simbólico)", "(symbolic)")}</p>;
}

/** Totales publicos del fondo, con una linea de ayuda por tarjeta. */
function PoolStats({ pool }: { pool: PoolData | null }) {
  const { lang, tr } = useLang();
  const locale = lang === "en" ? "en-US" : "es-PE";
  const pricePerShareSol = pool ? (sharePrice(pool) * 1e6) / 1e9 : 0.001;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat
        label={tr("Valor del fondo", "Pool value")}
        value={pool ? sol(pool.nav, lang) : "—"}
        hint={tr(
          "Todo lo que tiene el fondo: el SOL disponible más lo que las tiendas deben.",
          "Everything the pool holds: available SOL plus what stores owe.",
        )}
      />
      <Stat
        label={tr("Disponible para retiros", "Available to withdraw")}
        value={pool ? sol(pool.vaultBalance, lang) : "—"}
        hint={tr(
          "SOL que está en el fondo ahora mismo; de aquí salen los retiros de inversores y tiendas.",
          "SOL in the pool right now; investor and store withdrawals come from here.",
        )}
      />
      <Stat
        label={tr("Prestado a tiendas", "Lent to stores")}
        value={pool ? sol(Math.max(0, pool.totalDeployed - pool.totalCollected), lang) : "—"}
        hint={tr(
          "Lo que las tiendas aún deben (capital + comisión). Vuelve con cada venta.",
          "What stores still owe (principal + fee). It comes back with every sale.",
        )}
      />
      <Stat
        label={tr("Valor de 1 participación", "Value of 1 share")}
        value={pool ? `${pricePerShareSol.toLocaleString(locale, { minimumFractionDigits: 6, maximumFractionDigits: 6 })} SOL` : "—"}
        hint={
          pool && pricePerShareSol > 0.001
            ? tr(
                `Empezó en 0,001 SOL; subió ${((pricePerShareSol / 0.001 - 1) * 100).toFixed(2)}% por las comisiones.`,
                `Started at 0.001 SOL; up ${((pricePerShareSol / 0.001 - 1) * 100).toFixed(2)}% from fees.`,
              )
            : tr(
                "Empezó en 0,001 SOL y sube con cada comisión que cobra el fondo.",
                "Started at 0.001 SOL and rises with every fee the pool collects.",
              )
        }
      />
    </div>
  );
}

export default function InvestorView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const { lang, tr } = useLang();
  const locale = lang === "en" ? "en-US" : "es-PE";
  const [pool, setPool] = useState<PoolData | null>(DEMO_MODE ? mockPool : null);
  const [balance, setBalance] = useState<number | null>(null);
  const [shares, setShares] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("0.5");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const { busy, elapsed, run } = useTxRunner(toast);

  const load = useCallback(async () => {
    if (DEMO_MODE) return;
    try {
      setPool(await fetchPool(connection));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("No se pudo leer el fondo", "Couldn't read the pool"));
    }
    if (wallet) {
      const [b, s] = await Promise.all([solBalance(connection, wallet.publicKey), sharesBalance(connection, wallet.publicKey)]);
      setBalance(b);
      setShares(s);
    }
  }, [connection, wallet, tr]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  const price = pool ? sharePrice(pool) : 0.001; // lamports por unidad base de participacion
  const positionValue = Math.floor(shares * price);
  const liquidity = pool?.vaultBalance ?? 0;
  const maxWithdraw = Math.min(positionValue, liquidity);
  const sharesReady = Boolean(pool && pool.shareSupply > 0);
  const { deposited, withdrawn } = investorTotals(activity);
  const gain = positionValue + withdrawn - deposited;

  const depositValue = Number(amount);
  const depositLamports = toLamports(depositValue);
  const spendable = Math.max(0, (balance ?? 0) - FEE_RESERVE);
  const insufficient = balance !== null && depositLamports > spendable;
  const withdrawValue = Number(withdrawAmount);

  /** Tras una transaccion: guarda el movimiento verificado y refresca todo. */
  async function afterTx(signature: string) {
    await recordActivity(signature);
    setRefreshKey((k) => k + 1);
    await load();
  }

  const onDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositLamports || !wallet) return;
    run("deposit", async () => {
      const sig = await depositShares(connection, wallet, toUnits(depositValue));
      toast(tr(`Invertiste ${sol(depositLamports, lang)} en el fondo.`, `You invested ${sol(depositLamports, lang)} in the pool.`), {
        signature: sig,
      });
      await afterTx(sig);
    });
  };

  const onWithdraw = (all: boolean) =>
    run("withdraw", async () => {
      if (!wallet || !pool) throw new Error(tr("Conecta tu wallet", "Connect your wallet"));
      const target = all ? maxWithdraw : Math.min(toLamports(withdrawValue), maxWithdraw);
      const burn = all && maxWithdraw >= positionValue ? shares : Math.floor(target / price);
      if (burn <= 0) throw new Error(tr("Monto demasiado chico", "Amount too small"));
      const sig = await withdrawShares(connection, wallet, BigInt(burn));
      toast(
        tr(
          `Retiraste ≈ ${sol(Math.floor(burn * price), lang)} a tu wallet.`,
          `You withdrew ≈ ${sol(Math.floor(burn * price), lang)} to your wallet.`,
        ),
        { signature: sig },
      );
      setWithdrawAmount("");
      await afterTx(sig);
    });

  const header = (
    <>
      <PageTitle
        title={tr("Fondo de inversores", "Investor pool")}
        subtitle={tr(
          "Inviertes SOL en un fondo común que presta a tiendas con ventas verificadas. Las comisiones que pagan las tiendas hacen crecer tu inversión.",
          "You invest SOL in a shared pool that lends to stores with verified sales. The fees stores pay grow your investment.",
        )}
      />
      <p className="-mt-4 mb-6 text-xs text-slate-500">
        {tr(
          `Tasa simbólica de la demo: 1 SOL = US$ ${USD_PER_SOL} · S/ 3,75 por dólar. El SOL de devnet no tiene valor real.`,
          `Symbolic demo rate: 1 SOL = US$ ${USD_PER_SOL} · S/ 3.75 per dollar. Devnet SOL has no real value.`,
        )}
      </p>
      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}
    </>
  );

  // ---------- Sin wallet: solo totales del fondo + bienvenida ----------
  if (!wallet) {
    return (
      <>
        {header}
        <PoolStats pool={pool} />
        <div className="mt-6 space-y-6">
          <Welcome role="inversor" />
          <HowItWorks role="inversor" />
        </div>
      </>
    );
  }

  // ---------- Con wallet: solo la posicion de esta wallet ----------
  return (
    <>
      {header}

      <section className="mb-6 rounded-2xl border border-teal-200 bg-teal-50 p-5">
        <p className="text-sm text-teal-900">{tr("Tu resumen", "Your summary")}</p>
        <p className="mt-1 text-lg text-slate-900 sm:text-xl">
          {tr("Invertiste", "You invested")} <b>{sol(deposited, lang)}</b>
          {withdrawn > 0 && (
            <>
              {" "}· {tr("retiraste", "withdrew")} <b>{sol(withdrawn, lang)}</b>
            </>
          )}{" "}
          · {tr("hoy vale", "worth today")} <b>{sol(positionValue, lang)}</b> ·{" "}
          {gain >= 0 ? tr("ganaste", "earned") : tr("variación", "change")}{" "}
          <b className={gain >= 0 ? "text-emerald-700" : "text-red-700"}>
            {gain >= 0 ? "+" : "−"}
            {sol(Math.abs(gain), lang)}
          </b>
        </p>
        <p className="mt-1 text-xs text-teal-900/80">
          {tr(
            "“Hoy vale” es lo que te corresponde si retiras todo; “ganaste” = hoy vale + lo que ya retiraste − lo que invertiste.",
            "“Worth today” is what you'd get if you withdrew everything; “earned” = worth today + what you already withdrew − what you invested.",
          )}
        </p>
      </section>

      <PoolStats pool={pool} />

      {pool && !sharesReady && (
        <div className="mt-4"><Notice kind="warn">{tr("El token de participación del fondo aún no está activo.", "The pool's share token isn't active yet.")}</Notice></div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card>
          <h2 className="font-semibold text-slate-900">{tr("Tu inversión hoy", "Your investment today")}</h2>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{sol(positionValue, lang)}</p>
          <Symbolic solAmount={fromUnits(positionValue)} />
          <p className="mt-2 text-xs text-slate-500">
            {tr(
              `Tienes ${(shares / 1e6).toLocaleString(locale, { maximumFractionDigits: 3 })} participaciones. En Phantom aparecen como “Token desconocido” (mint Doj2…): es tu comprobante del fondo.`,
              `You hold ${(shares / 1e6).toLocaleString(locale, { maximumFractionDigits: 3 })} shares. Phantom shows them as “Unknown token” (mint Doj2…): it's your receipt for the pool.`,
            )}
          </p>
          <p className="mt-3 text-sm text-slate-600">
            {tr("SOL en tu wallet:", "SOL in your wallet:")} <b>{balance === null ? "—" : sol(balance, lang)}</b>
          </p>
          <a href={FAUCET_URL} target="_blank" rel="noreferrer" className={buttonClass + " mt-3 w-full bg-slate-800 hover:bg-slate-900"}>
            {tr("Conseguir SOL de devnet ↗", "Get devnet SOL ↗")}
          </a>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">{tr("Invertir", "Invest")}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Tu SOL entra al fondo y recibes participaciones al valor de hoy.", "Your SOL goes into the pool and you get shares at today's value.")}
          </p>
          <form onSubmit={onDeposit} className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="monto">{tr("Monto en SOL", "Amount in SOL")}</label>
            <input id="monto" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Symbolic solAmount={depositValue} />
            {depositLamports > 0 && pool && (
              <p className="text-xs text-slate-500">
                {tr(
                  `Recibes ≈ ${(depositLamports / price / 1e6).toLocaleString(locale, { maximumFractionDigits: 3 })} participaciones`,
                  `You get ≈ ${(depositLamports / price / 1e6).toLocaleString(locale, { maximumFractionDigits: 3 })} shares`,
                )}
              </p>
            )}
            {balance !== null && balance < FEE_RESERVE && (
              <Notice kind="warn">{tr("No tienes SOL de devnet: consíguelo en faucet.solana.com.", "You have no devnet SOL: get some at faucet.solana.com.")}</Notice>
            )}
            {insufficient && balance !== null && balance >= FEE_RESERVE && (
              <Notice kind="warn">{tr("Supera tu saldo (dejamos 0,01 SOL para comisiones).", "Exceeds your balance (we keep 0.01 SOL for fees).")}</Notice>
            )}
            <button className={buttonClass + " w-full"} disabled={busy !== null || !depositLamports || insufficient || !sharesReady}>
              {busy === "deposit" ? tr("Firmando…", "Signing…") : tr("Invertir", "Invest")}
            </button>
            {busy === "deposit" && <p className="text-xs font-medium text-amber-800">{signHint(elapsed, lang)}</p>}
          </form>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">{tr("Retirar", "Withdraw")}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Puedes retirar hasta", "You can withdraw up to")} <b>{sol(maxWithdraw, lang)}</b>
            {positionValue > liquidity
              ? tr(": el resto está prestado a tiendas y vuelve con sus ventas.", ": the rest is lent to stores and comes back with their sales.")
              : tr(". Llega como SOL a tu wallet.", ". It arrives as SOL in your wallet.")}
          </p>
          <div className="mt-3 space-y-2">
            <label className="block text-sm text-slate-700" htmlFor="retiro">{tr("Monto en SOL", "Amount in SOL")}</label>
            <input
              id="retiro"
              className={inputClass}
              inputMode="decimal"
              placeholder={tr("0,00", "0.00")}
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
            />
            <Symbolic solAmount={withdrawValue} />
            <div className="flex gap-2">
              <button
                className={buttonClass + " flex-1"}
                onClick={() => onWithdraw(false)}
                disabled={busy !== null || !(withdrawValue > 0) || toLamports(withdrawValue) > maxWithdraw}
              >
                {busy === "withdraw" ? tr("Firmando…", "Signing…") : tr("Retirar", "Withdraw")}
              </button>
              <button
                className="rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                onClick={() => onWithdraw(true)}
                disabled={busy !== null || maxWithdraw <= 0}
              >
                {tr("Todo", "All")}
              </button>
            </div>
            {busy === "withdraw" && <p className="text-xs font-medium text-amber-800">{signHint(elapsed, lang)}</p>}
          </div>
          {pool && (
            <p className="mt-4 text-xs text-slate-500">
              <a className="underline" href={explorerAddress(pool.address)} target="_blank" rel="noreferrer">
                {tr("Ver el fondo en Explorer ↗", "View the pool on Explorer ↗")}
              </a>
            </p>
          )}
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        <MyActivity wallet={wallet.publicKey.toBase58()} kinds={["deposit", "withdraw"]} refreshKey={refreshKey} onRows={setActivity} />
        <HowItWorks role="inversor" />
      </div>
    </>
  );
}
