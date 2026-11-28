"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { DEMO_MERCHANT, DEMO_MODE, explorerAddress } from "@/lib/config";
import { fromUnits, pen, toUnits, usdc } from "@/lib/format";
import { applyDraw, applyPayment, mockAdvance } from "@/lib/mock";
import { drawAdvance, fetchAdvance } from "@/lib/program";
import { available, outstanding, type AdvanceData } from "@/lib/types";

const DEMO_PRICES = [49, 69, 79, 99, 119];

export default function StoreView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const [adv, setAdv] = useState<AdvanceData | null>(DEMO_MODE ? mockAdvance : null);
  const [loaded, setLoaded] = useState(DEMO_MODE);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("50");
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(0);
  const advRef = useRef(adv);
  useEffect(() => {
    advRef.current = adv;
  }, [adv]);

  // Sin wallet conectada, mostramos (solo lectura) la linea de la tienda de demo.
  const viewing = wallet?.publicKey ?? DEMO_MERCHANT;
  const readOnly = !wallet;

  const load = useCallback(async () => {
    if (DEMO_MODE || !viewing) return;
    try {
      setAdv(await fetchAdvance(connection, viewing));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer tu línea");
    } finally {
      setLoaded(true);
    }
  }, [connection, viewing]);

  useEffect(() => {
    if (DEMO_MODE) return;
    const first = setTimeout(load, 0);
    const t = setInterval(load, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  // Demo: llega un pago verificado de Mercado Pago cada 5 s y la linea sube.
  useEffect(() => {
    if (!DEMO_MODE) return;
    const t = setInterval(() => {
      const current = advRef.current;
      if (!current) return;
      const price = DEMO_PRICES[Math.floor(Math.random() * DEMO_PRICES.length)];
      const { next, retained, growth } = applyPayment(current, price);
      advRef.current = next;
      setAdv(next);
      setPulse((p) => p + 1);
      toast(
        `Pago verificado de ${pen(price)} · alícuota ${usdc(retained)} · cupo +${usdc(growth)}`,
        { kind: "info" },
      );
    }, 5_000);
    return () => clearInterval(t);
  }, [toast]);

  const value = Number(amount);
  const units = Number.isFinite(value) && value > 0 ? toUnits(value) : BigInt(0);
  const avail = adv ? available(adv) : 0;
  const tooMuch = units > BigInt(avail);

  async function onDraw(e: React.FormEvent) {
    e.preventDefault();
    if (!units || !adv) return;
    setBusy(true);
    try {
      if (DEMO_MODE) {
        await new Promise((r) => setTimeout(r, 700));
        const next = applyDraw(adv, Number(units));
        advRef.current = next;
        setAdv(next);
        toast(`Retiro simulado de ${usdc(Number(units))}.`);
      } else {
        if (!wallet) throw new Error("Conecta tu wallet");
        const sig = await drawAdvance(connection, wallet, units);
        toast(`Retiraste ${usdc(Number(units))}.`, { signature: sig });
        await load();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al retirar", { kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (!DEMO_MODE && !viewing) {
    return (
      <>
        <PageTitle title="Tu línea de crédito" />
        <Notice>Conecta la wallet de tu tienda para ver tu línea.</Notice>
      </>
    );
  }

  if (!adv) {
    return (
      <>
        <PageTitle title="Tu línea de crédito" />
        {error ? (
          <Notice kind="error">{error}</Notice>
        ) : (
          <Notice>{loaded ? "Esta wallet aún no tiene una línea abierta." : "Cargando…"}</Notice>
        )}
      </>
    );
  }

  const owed = outstanding(adv);
  const paidPct = adv.totalDue > 0 ? Math.min(100, (adv.repaid / adv.totalDue) * 100) : 0;
  const limitPct = (adv.creditLimit / adv.maxCreditLimit) * 100;
  const retentionPct = adv.retentionBps / 100;

  return (
    <>
      <PageTitle
        title="Tu línea de crédito"
        subtitle={`Tu línea sube con cada pago verificado en Mercado Pago y se paga sola con el ${retentionPct}% de cada venta.`}
      />
      {!DEMO_MODE && readOnly && (
        <div className="mb-6">
          <Notice>
            Estás viendo la línea real de la tienda de demo en devnet (solo lectura). Conecta tu
            wallet para ver la tuya.
          </Notice>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-5">
        <Card className="md:col-span-3">
          <p className="text-sm font-medium text-slate-500">Disponible para retirar</p>
          <p key={pulse} className="pulse-up mt-1 text-4xl font-semibold tabular-nums text-slate-900 sm:text-5xl">
            {usdc(avail)}
          </p>

          <div className="mt-6">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Cupo: <span className="font-medium text-slate-900">{usdc(adv.creditLimit)}</span></span>
              <span>Máximo {usdc(adv.maxCreditLimit)}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-teal-600 transition-all duration-700" style={{ width: `${limitPct}%` }} />
            </div>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Pagado: <span className="font-medium text-slate-900">{usdc(adv.repaid)}</span></span>
              <span>de {usdc(adv.totalDue)}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${paidPct}%` }} />
            </div>
          </div>

          <form onSubmit={onDraw} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label htmlFor="retiro" className="sr-only">Monto a retirar en USDC</label>
            <input id="retiro" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button
              className={buttonClass + " sm:w-40"}
              disabled={busy || !units || tooMuch || (!DEMO_MODE && readOnly)}
            >
              {busy ? "Enviando…" : !DEMO_MODE && readOnly ? "Conecta tu wallet" : "Retirar"}
            </button>
          </form>
          {tooMuch && <p className="mt-2 text-sm text-amber-800">Supera tu disponible.</p>}
          <p className="mt-2 text-xs text-slate-500">Comisión por retiro: {adv.feeBps / 100}%.</p>
        </Card>

        <div className="grid gap-3 md:col-span-2">
          <Stat label="Debes" value={usdc(owed)} hint={adv.status === "repaid" ? "¡Línea al día!" : undefined} />
          <Stat label="Alícuota por venta" value={`${retentionPct}%`} hint="Se descuenta vía Mercado Pago" />
          <Stat label="Puntaje de riesgo" value={(adv.riskScore / 10).toFixed(1)} hint="Volumen, frecuencia, reembolsos y contracargos" />
          <Stat label="Pagos verificados" value={adv.salesCount} hint={`Cada pago sube tu cupo ${adv.creditGrowthBps / 100}% de su monto`} />
        </div>
      </div>

      {!DEMO_MODE && (
        <p className="mt-6 text-sm text-slate-500">
          <a className="text-teal-800 underline" href={explorerAddress(adv.address)} target="_blank" rel="noreferrer">
            Ver tu línea en Solana Explorer ↗
          </a>
          {" · "}Capital retirado: {fromUnits(adv.principal).toLocaleString("es-PE")} USDC
        </p>
      )}
    </>
  );
}
