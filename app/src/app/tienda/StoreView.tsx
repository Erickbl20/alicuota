"use client";

import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MyActivity } from "@/components/MyActivity";
import { HowItWorks, Welcome } from "@/components/Welcome";
import { recordActivity } from "@/lib/activity";
import { DecisionBadge, FactorBars, scoreColor } from "@/components/Score";
import { Card, Notice, PageTitle, Stat, buttonClass, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { DEMO_MODE, explorerAddress, explorerTx } from "@/lib/config";
import { callFunction, db, recentSales, type SaleRow, type StoreRow } from "@/lib/data";
import { pen, shortKey, sol, symbolic, timeAgo, fromUnits, toUnits } from "@/lib/format";
import { drawAdvance, fetchAdvance, fetchPool } from "@/lib/program";
import { signHint, useTxRunner } from "@/lib/useTx";
import { PublicKey } from "@solana/web3.js";
import { available, outstanding, type AdvanceData } from "@/lib/types";

const KIND_LABEL: Record<SaleRow["kind"], { label: string; cls: string }> = {
  approved: { label: "Venta", cls: "text-emerald-700" },
  refund: { label: "Reembolso", cls: "text-amber-700" },
  chargeback: { label: "Contracargo", cls: "text-red-700" },
};

type SimResult = { payment_id: string; results: { status: number; body: Record<string, unknown> }[] };

export default function StoreView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const [store, setStore] = useState<StoreRow | null>(null);
  const [storeLoaded, setStoreLoaded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [adv, setAdv] = useState<AdvanceData | null>(null);
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [freshSale, setFreshSale] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pulse, setPulse] = useState(0);
  const [poolLiquidity, setPoolLiquidity] = useState<number | null>(null);
  const lastLimit = useRef<number | null>(null);

  const [amount, setAmount] = useState("99");
  const [kind, setKind] = useState<SaleRow["kind"]>("approved");
  const [simBusy, setSimBusy] = useState<string | null>(null);
  const [drawAmount, setDrawAmount] = useState("0.2");
  const { busy: drawTx, elapsed: drawElapsed, run: runTx } = useTxRunner(toast);
  const drawBusy = drawTx !== null;

  // Solo la tienda de la wallet conectada (nunca se piden las demas tiendas).
  const isOwner = Boolean(wallet && store && wallet.publicKey.toBase58() === store.merchant_pubkey);
  // Solo las tiendas reales retiran; las mockup solo muestran su linea.
  const canDraw = isOwner && !store?.is_mock;

  // La tienda de esta wallet + Realtime de sus cambios (puntaje, decision).
  const walletKey = wallet?.publicKey.toBase58();
  useEffect(() => {
    if (DEMO_MODE || !walletKey) return;
    let alive = true;
    db()
      .from("stores")
      .select("*")
      .eq("merchant_pubkey", walletKey)
      .neq("decision", "archived")
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setError(error.message);
        setStore((data as StoreRow) ?? null);
        setStoreLoaded(true);
      });
    const ch = db()
      .channel(`store-${walletKey}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "stores", filter: `merchant_pubkey=eq.${walletKey}` }, (msg) => {
        const row = msg.new as StoreRow;
        if (!row?.id) return;
        setStore(row.decision === "archived" ? null : row);
      })
      .subscribe();
    return () => {
      alive = false;
      db().removeChannel(ch);
    };
  }, [walletKey]);

  // Linea en la cadena.
  const loadLine = useCallback(async () => {
    if (!store) return;
    try {
      const [a, pool] = await Promise.all([
        fetchAdvance(connection, new PublicKey(store.merchant_pubkey)),
        fetchPool(connection),
      ]);
      setPoolLiquidity(pool.vaultBalance);
      if (a && lastLimit.current !== null && a.creditLimit !== lastLimit.current) setPulse((p) => p + 1);
      lastLimit.current = a?.creditLimit ?? null;
      setAdv(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer la línea");
    }
  }, [connection, store]);

  useEffect(() => {
    if (DEMO_MODE || !store) return;
    const first = setTimeout(loadLine, 0);
    const t = setInterval(loadLine, 8_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [loadLine, store]);

  // Historial reciente + Realtime de ventas nuevas.
  const storeId = store?.id;
  useEffect(() => {
    if (DEMO_MODE || !storeId) return;
    let alive = true;
    recentSales(storeId).then((s) => alive && setSales(s)).catch(() => {});
    const ch = db()
      .channel(`sales-${storeId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "sales_history", filter: `store_id=eq.${storeId}` },
        (msg) => {
          const row = msg.new as SaleRow;
          setFreshSale(row.id);
          setSales((prev) => [row, ...prev].slice(0, 15));
          if (row.kind === "approved") setTimeout(loadLine, 1_500);
        },
      )
      .subscribe();
    return () => {
      alive = false;
      db().removeChannel(ch);
    };
  }, [storeId, loadLine]);

  async function simulate(attack?: "duplicate" | "bad_signature") {
    if (!store) return;
    setSimBusy(attack ?? "sale");
    try {
      const r = await callFunction<SimResult>("simulate-sale", {
        store_id: store.id,
        amount_pen: Number(amount),
        kind: attack ? "approved" : kind,
        attack,
      });
      const [first, second] = r.results;
      if (attack === "bad_signature") {
        toast(
          first.status === 401 ? "Firma falsa rechazada por el webhook (401). No se registró nada." : `Respuesta inesperada: ${first.status}`,
          { kind: first.status === 401 ? "info" : "error" },
        );
      } else if (first.status !== 200) {
        toast(`No se registró: ${String(first.body.error ?? first.status)}`, { kind: "error" });
      } else if (attack === "duplicate") {
        toast(
          second?.body.duplicate
            ? `Pago #${r.payment_id} registrado una vez; el reenvío fue rechazado como duplicado.`
            : "El duplicado no se detectó",
          { kind: second?.body.duplicate ? "info" : "error", signature: first.body.signature as string | undefined },
        );
      } else {
        const k = first.body.kind as SaleRow["kind"];
        toast(
          k === "approved"
            ? `Venta de ${pen(Number(amount))} registrada en Solana · alícuota ${Number(first.body.retained_usdc).toFixed(4)} SOL`
            : `${KIND_LABEL[k].label} registrado fuera de la cadena · puntaje ${first.body.score}`,
          { signature: (first.body.signature as string) || undefined },
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al simular", { kind: "error" });
    } finally {
      setSimBusy(null);
    }
  }

  function onDraw(e: React.FormEvent) {
    e.preventDefault();
    if (!wallet) return;
    runTx("draw", async () => {
      const units = toUnits(Number(drawAmount));
      const sig = await drawAdvance(connection, wallet, units);
      toast(`Retiraste ${sol(Number(units))} a tu wallet.`, { signature: sig });
      await recordActivity(sig);
      setRefreshKey((k) => k + 1);
      await loadLine();
    });
  }

  if (DEMO_MODE) {
    return (
      <>
        <PageTitle title="Tienda" />
        <Notice>Esta vista usa Supabase y devnet; desactiva NEXT_PUBLIC_DEMO_MODE.</Notice>
      </>
    );
  }

  const m = store?.metrics ?? {};
  // Lo que la linea permite (cupo - deuda) y lo que realmente se puede retirar hoy (limitado por la liquidez del fondo).
  const lineAvail = adv ? available(adv) : 0;
  const avail = poolLiquidity === null ? lineAvail : Math.min(lineAvail, poolLiquidity);
  const limitedByPool = poolLiquidity !== null && poolLiquidity < lineAvail;
  const owed = adv ? outstanding(adv) : 0;
  const paidPct = adv && adv.totalDue > 0 ? Math.min(100, (adv.repaid / adv.totalDue) * 100) : 0;
  const limitPct = adv ? (adv.creditLimit / adv.maxCreditLimit) * 100 : 0;
  const drawUnits = Number(drawAmount) > 0 ? toUnits(Number(drawAmount)) : BigInt(0);

  // ---------- Sin wallet: solo bienvenida ----------
  if (!wallet) {
    return (
      <>
        <PageTitle title="Tu tienda" subtitle="Una línea de crédito en SOL que crece con tus ventas verificadas y se paga sola." />
        <div className="space-y-6">
          <Welcome role="tienda" />
          <HowItWorks role="tienda" />
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={store ? store.name : "Tu tienda"}
        subtitle="Tu línea sube con cada venta verificada y se paga sola con un porcentaje de cada venta."
      />

      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}
      {storeLoaded && !store && (
        <div className="space-y-6">
          <Notice>
            Tu wallet ({shortKey(wallet.publicKey.toBase58())}) todavía no tiene una tienda.{" "}
            <Link className="font-medium underline" href="/tienda/alta">Dala de alta aquí</Link>: analizamos 90 días de ventas y, si apruebas, abrimos tu línea en Solana.
          </Notice>
          <HowItWorks role="tienda" />
        </div>
      )}
      {!storeLoaded && <p className="text-sm text-slate-500">Buscando tu tienda…</p>}

      {store && adv && (
        <section className="mb-6 rounded-2xl border border-teal-200 bg-teal-50 p-5">
          <p className="text-sm text-teal-900">Tu resumen</p>
          <p className="mt-1 text-lg text-slate-900 sm:text-xl">
            Recibiste <b>{sol(adv.principal)}</b> · pagaste <b>{sol(adv.repaid)}</b> · debes <b>{sol(owed)}</b> · puedes retirar{" "}
            <b className="text-emerald-700">{sol(avail)}</b>
            {limitedByPool && <span className="text-sm text-slate-500"> (tu cupo libre es {sol(lineAvail)})</span>}
          </p>
          <p className="mt-1 text-xs text-teal-900/80">
            “Debes” incluye la comisión del 5 % de cada retiro. Cada venta verificada descuenta el {adv.retentionBps / 100}% de su monto de tu deuda.
          </p>
        </section>
      )}

      {store && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Linea en la cadena */}
          <Card className="lg:col-span-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Disponible para retirar</p>
              <DecisionBadge decision={store.decision} />
            </div>
            {store.decision === "rejected" ? (
              <p className="mt-3 text-sm text-red-800">Rechazada: el puntaje no alcanzó para abrir una línea.</p>
            ) : !adv ? (
              <p className="mt-3 text-sm text-slate-500">Leyendo la línea en Solana…</p>
            ) : (
              <>
                <p key={pulse} className="pulse-up mt-1 text-4xl font-semibold tabular-nums text-slate-900 sm:text-5xl">
                  {sol(avail)}
                </p>
                <p className="text-xs text-slate-500">{symbolic(fromUnits(avail))} (tasa simbólica: 1 SOL = US$ 500)</p>
                <p className="mt-1 text-xs text-slate-500">
                  {limitedByPool
                    ? `Tu línea permite ${sol(lineAvail)} (cupo menos lo que debes), pero el fondo hoy tiene ${sol(poolLiquidity ?? 0)} disponibles: puedes retirar lo menor. Crece cuando entran inversiones o las tiendas pagan.`
                    : "Es tu cupo menos lo que debes. Lo que retiras llega como SOL a tu wallet."}
                </p>
                <div className="mt-5">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>Cupo: <b className="text-slate-900">{sol(adv.creditLimit)}</b></span>
                    <span>Máximo {sol(adv.maxCreditLimit)}</span>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-teal-600 transition-all duration-700" style={{ width: `${limitPct}%` }} />
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>Pagado: <b className="text-slate-900">{sol(adv.repaid)}</b></span>
                    <span>Debe {sol(owed)}</span>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${paidPct}%` }} />
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Llega como SOL nativo a tu wallet · alícuota {adv.retentionBps / 100}% por venta · comisión por retiro {adv.feeBps / 100}% · cupo +{adv.creditGrowthBps / 100}% de cada venta ·{" "}
                  <a className="underline" href={explorerAddress(adv.address)} target="_blank" rel="noreferrer">línea en Explorer ↗</a>
                </p>

                {canDraw ? (
                  <form onSubmit={onDraw} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="retiro" className="sr-only">Monto a retirar en SOL</label>
                    <input id="retiro" className={inputClass} inputMode="decimal" value={drawAmount} onChange={(e) => setDrawAmount(e.target.value)} />
                    <button className={buttonClass + " sm:w-44"} disabled={drawBusy || !drawUnits || drawUnits > BigInt(avail)}>
                      {drawBusy ? "Firmando…" : "Retirar SOL"}
                    </button>
                  </form>
                ) : null}
                {canDraw && drawBusy && <p className="mt-2 text-xs font-medium text-amber-800">{signHint(drawElapsed)}</p>}
                {!canDraw && (
                  <p className="mt-4 text-xs text-slate-500">
                    {store.is_mock
                      ? "Tienda mockup: muestra su línea pero no retira."
                      : `Para retirar, conecta la wallet de esta tienda (${shortKey(store.merchant_pubkey)}).`}
                  </p>
                )}
              </>
            )}
          </Card>

          {/* Puntaje */}
          <Card>
            <p className="text-sm font-medium text-slate-500">Puntaje de riesgo</p>
            <p key={store.updated_at} className={`pulse-up mt-1 text-4xl font-semibold tabular-nums ${scoreColor(store.risk_score)}`}>
              {store.risk_score?.toFixed(1) ?? "—"}
            </p>
            <p className="mb-4 text-xs text-slate-500">
              De 0 a 100: mide qué tan sanas son tus ventas. Sube con más ventas estables y baja con reembolsos y contracargos.
            </p>
            <FactorBars factors={store.factors} />
          </Card>

          {/* Simular */}
          <Card className="lg:col-span-2">
            <h2 className="font-semibold text-slate-900">Simular venta</h2>
            <p className="mt-1 text-sm text-slate-600">
              Se firma en el servidor como un webhook de Mercado Pago y pasa por el mismo camino verificado.
              Las ventas aprobadas se registran en Solana; reembolsos y contracargos solo bajan el puntaje.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <div className="sm:w-36">
                <label htmlFor="monto" className="text-xs text-slate-500">Monto (S/)</label>
                <input id="monto" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="flex-1">
                <p className="text-xs text-slate-500">Tipo</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                  {(Object.keys(KIND_LABEL) as SaleRow["kind"][]).map((k) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() => setKind(k)}
                      className={`rounded-lg px-2 py-1.5 text-sm ${kind === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}
                    >
                      {k === "approved" ? "Aprobada" : KIND_LABEL[k].label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                className={buttonClass + " self-end sm:w-40"}
                onClick={() => simulate()}
                disabled={Boolean(simBusy) || store.decision === "rejected" || !(Number(amount) > 0)}
              >
                {simBusy === "sale" ? "Verificando…" : "Simular"}
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-sm">
              <span className="self-center text-xs text-slate-500">Probar protecciones:</span>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50" disabled={Boolean(simBusy) || store.decision === "rejected"} onClick={() => simulate("duplicate")}>
                {simBusy === "duplicate" ? "Enviando…" : "Enviar pago duplicado"}
              </button>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50" disabled={Boolean(simBusy) || store.decision === "rejected"} onClick={() => simulate("bad_signature")}>
                {simBusy === "bad_signature" ? "Enviando…" : "Enviar firma falsa"}
              </button>
            </div>
          </Card>

          {/* Historial */}
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Ventas 30 días" value={pen(Number(m.volume_30d_pen ?? 0))} hint={`${m.orders_30d ?? 0} ventas`} />
            <Stat label="Ventas 90 días" value={m.approved_90d ?? 0} />
            <Stat label="Reembolsos" value={m.refunds_90d ?? 0} hint={`${((m.refund_rate ?? 0) * 100).toFixed(1)}%`} />
            <Stat label="Contracargos" value={m.chargebacks_90d ?? 0} hint={`${((m.chargeback_rate ?? 0) * 100).toFixed(2)}%`} />
          </div>

          <Card className="lg:col-span-3 overflow-hidden p-0">
            <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">Historial reciente</div>
            <p className="px-5 pt-2 text-xs text-slate-500">Tus ventas (simuladas). Las aprobadas tienen un recibo en Solana.</p>
            <ul className="divide-y divide-slate-100 text-sm">
              {sales.length === 0 && <li className="px-5 py-4 text-slate-500">Sin ventas todavía.</li>}
              {sales.map((s) => (
                <li key={s.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 ${s.id === freshSale ? "row-in" : ""}`}>
                  <span className={`w-24 font-medium ${KIND_LABEL[s.kind].cls}`}>{KIND_LABEL[s.kind].label}</span>
                  <span className="w-24 tabular-nums text-slate-900">{pen(Number(s.amount_pen))}</span>
                  <span className="text-xs text-slate-500">{s.source === "history" ? "historial" : "en vivo"} · {timeAgo(s.occurred_at)}</span>
                  <span className="ml-auto text-xs">
                    {s.tx_signature ? (
                      <a className="text-teal-800 underline" href={explorerTx(s.tx_signature)} target="_blank" rel="noreferrer">Explorer ↗</a>
                    ) : s.source === "live" && s.kind !== "approved" ? (
                      <span className="text-slate-400">fuera de la cadena</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="lg:col-span-3">
            <MyActivity wallet={wallet.publicKey.toBase58()} kinds={["draw"]} refreshKey={refreshKey} />
          </div>
          <div className="lg:col-span-3">
            <HowItWorks role="tienda" />
          </div>
        </div>
      )}
    </>
  );
}
