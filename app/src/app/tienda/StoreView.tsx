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
import { useLang } from "@/i18n/client";
import { DEMO_MODE, explorerAddress, explorerTx } from "@/lib/config";
import { callFunction, db, recentSales, type SaleRow, type StoreRow } from "@/lib/data";
import { pen, shortKey, sol, symbolic, timeAgo, fromUnits, toUnits } from "@/lib/format";
import { drawAdvance, fetchAdvance, fetchPool } from "@/lib/program";
import { signHint, useTxRunner } from "@/lib/useTx";
import { PublicKey } from "@solana/web3.js";
import { available, outstanding, type AdvanceData } from "@/lib/types";

const KIND_LABEL: Record<SaleRow["kind"], { label: { es: string; en: string }; cls: string }> = {
  approved: { label: { es: "Venta", en: "Sale" }, cls: "text-emerald-700" },
  refund: { label: { es: "Reembolso", en: "Refund" }, cls: "text-amber-700" },
  chargeback: { label: { es: "Contracargo", en: "Chargeback" }, cls: "text-red-700" },
};

type SimResult = { payment_id: string; results: { status: number; body: Record<string, unknown> }[] };

export default function StoreView() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const toast = useToast();
  const { lang, tr } = useLang();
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
      setError(e instanceof Error ? e.message : tr("No se pudo leer la línea", "Could not read the credit line"));
    }
  }, [connection, store, tr]);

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
          first.status === 401
            ? tr("Firma falsa rechazada por el webhook (401). No se registró nada.", "Fake signature rejected by the webhook (401). Nothing was recorded.")
            : tr(`Respuesta inesperada: ${first.status}`, `Unexpected response: ${first.status}`),
          { kind: first.status === 401 ? "info" : "error" },
        );
      } else if (first.status !== 200) {
        toast(tr(`No se registró: ${String(first.body.error ?? first.status)}`, `Not recorded: ${String(first.body.error ?? first.status)}`), { kind: "error" });
      } else if (attack === "duplicate") {
        toast(
          second?.body.duplicate
            ? tr(
                `Pago #${r.payment_id} registrado una vez; el reenvío fue rechazado como duplicado.`,
                `Payment #${r.payment_id} recorded once; the resend was rejected as a duplicate.`,
              )
            : tr("El duplicado no se detectó", "The duplicate was not detected"),
          { kind: second?.body.duplicate ? "info" : "error", signature: first.body.signature as string | undefined },
        );
      } else {
        const k = first.body.kind as SaleRow["kind"];
        toast(
          k === "approved"
            ? tr(
                `Venta de ${pen(Number(amount), lang)} registrada en Solana · alícuota ${Number(first.body.retained_usdc).toFixed(4)} SOL`,
                `${pen(Number(amount), lang)} sale recorded on Solana · alícuota ${Number(first.body.retained_usdc).toFixed(4)} SOL`,
              )
            : tr(
                `${KIND_LABEL[k].label.es} registrado fuera de la cadena · puntaje ${first.body.score}`,
                `${KIND_LABEL[k].label.en} recorded off-chain · score ${first.body.score}`,
              ),
          { signature: (first.body.signature as string) || undefined },
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : tr("Error al simular", "Simulation failed"), { kind: "error" });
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
      toast(tr(`Retiraste ${sol(Number(units), lang)} a tu wallet.`, `You withdrew ${sol(Number(units), lang)} to your wallet.`), { signature: sig });
      await recordActivity(sig);
      setRefreshKey((k) => k + 1);
      await loadLine();
    });
  }

  if (DEMO_MODE) {
    return (
      <>
        <PageTitle title={tr("Tienda", "Store")} />
        <Notice>{tr("Esta vista usa Supabase y devnet; desactiva NEXT_PUBLIC_DEMO_MODE.", "This view uses Supabase and devnet; disable NEXT_PUBLIC_DEMO_MODE.")}</Notice>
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
        <PageTitle
          title={tr("Tu tienda", "Your store")}
          subtitle={tr(
            "Una línea de crédito en SOL que crece con tus ventas verificadas y se paga sola.",
            "A SOL credit line that grows with your verified sales and repays itself.",
          )}
        />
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
        title={store ? store.name : tr("Tu tienda", "Your store")}
        subtitle={tr(
          "Tu línea sube con cada venta verificada y se paga sola con un porcentaje de cada venta.",
          "Your line grows with every verified sale and repays itself with a percentage of each sale.",
        )}
      />

      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}
      {storeLoaded && !store && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-teal-200 bg-teal-50 p-6">
            <p className="text-sm text-teal-900">
              {tr(
                `Tu wallet (${shortKey(wallet.publicKey.toBase58())}) todavía no tiene una tienda.`,
                `Your wallet (${shortKey(wallet.publicKey.toBase58())}) doesn't have a store yet.`,
              )}
            </p>
            <Link href="/tienda/crear" className={buttonClass + " mt-3 px-6 py-3 text-base"}>
              {tr("Crear mi tienda", "Create my store")}
            </Link>
            <p className="mt-3 text-sm text-slate-600">
              {tr(
                "Toma unos segundos: analizamos 90 días de ventas, calculamos tu puntaje y, si apruebas, abrimos tu línea de crédito en Solana.",
                "It takes a few seconds: we analyze 90 days of sales, calculate your score and, if you qualify, open your credit line on Solana.",
              )}
            </p>
          </section>
          <HowItWorks role="tienda" />
        </div>
      )}
      {!storeLoaded && <p className="text-sm text-slate-500">{tr("Buscando tu tienda…", "Looking for your store…")}</p>}

      {store && adv && (
        <section className="mb-6 rounded-2xl border border-teal-200 bg-teal-50 p-5">
          <p className="text-sm text-teal-900">{tr("Tu resumen", "Your summary")}</p>
          <p className="mt-1 text-lg text-slate-900 sm:text-xl">
            {tr(
              <>
                Recibiste <b>{sol(adv.principal, lang)}</b> · pagaste <b>{sol(adv.repaid, lang)}</b> · debes <b>{sol(owed, lang)}</b> · puedes retirar{" "}
              </>,
              <>
                You received <b>{sol(adv.principal, lang)}</b> · repaid <b>{sol(adv.repaid, lang)}</b> · owe <b>{sol(owed, lang)}</b> · can withdraw{" "}
              </>,
            )}
            <b className="text-emerald-700">{sol(avail, lang)}</b>
            {limitedByPool && (
              <span className="text-sm text-slate-500">
                {tr(` (tu cupo libre es ${sol(lineAvail, lang)})`, ` (your available limit is ${sol(lineAvail, lang)})`)}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-teal-900/80">
            {tr(
              `“Debes” incluye la comisión del 5 % de cada retiro. Cada venta verificada descuenta el ${adv.retentionBps / 100}% de su monto de tu deuda.`,
              `“Owe” includes the 5% fee on each withdrawal. Each verified sale takes ${adv.retentionBps / 100}% of its amount off your debt.`,
            )}
          </p>
        </section>
      )}

      {store && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Linea en la cadena */}
          <Card className="lg:col-span-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">{tr("Disponible para retirar", "Available to withdraw")}</p>
              <DecisionBadge decision={store.decision} />
            </div>
            {store.decision === "rejected" ? (
              <p className="mt-3 text-sm text-red-800">{tr("Rechazada: el puntaje no alcanzó para abrir una línea.", "Rejected: the score was too low to open a line.")}</p>
            ) : !adv ? (
              <p className="mt-3 text-sm text-slate-500">{tr("Leyendo la línea en Solana…", "Reading the line on Solana…")}</p>
            ) : (
              <>
                <p key={pulse} className="pulse-up mt-1 text-4xl font-semibold tabular-nums text-slate-900 sm:text-5xl">
                  {sol(avail, lang)}
                </p>
                <p className="text-xs text-slate-500">
                  {symbolic(fromUnits(avail), lang)} {tr("(tasa simbólica: 1 SOL = US$ 500)", "(symbolic rate: 1 SOL = US$ 500)")}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {limitedByPool
                    ? tr(
                        `Tu línea permite ${sol(lineAvail, lang)} (cupo menos lo que debes), pero el fondo hoy tiene ${sol(poolLiquidity ?? 0, lang)} disponibles: puedes retirar lo menor. Crece cuando entran inversiones o las tiendas pagan.`,
                        `Your line allows ${sol(lineAvail, lang)} (credit limit minus what you owe), but the pool has ${sol(poolLiquidity ?? 0, lang)} available today: you can withdraw the lower amount. It grows as investments come in or stores repay.`,
                      )
                    : tr(
                        "Es tu cupo menos lo que debes. Lo que retiras llega como SOL a tu wallet.",
                        "Your credit limit minus what you owe. Withdrawals arrive as SOL in your wallet.",
                      )}
                </p>
                <div className="mt-5">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>{tr("Cupo", "Credit limit")}: <b className="text-slate-900">{sol(adv.creditLimit, lang)}</b></span>
                    <span>{tr("Máximo", "Max")} {sol(adv.maxCreditLimit, lang)}</span>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-teal-600 transition-all duration-700" style={{ width: `${limitPct}%` }} />
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>{tr("Pagado", "Repaid")}: <b className="text-slate-900">{sol(adv.repaid, lang)}</b></span>
                    <span>{tr("Debe", "Owed")} {sol(owed, lang)}</span>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${paidPct}%` }} />
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  {tr(
                    `Llega como SOL nativo a tu wallet · alícuota ${adv.retentionBps / 100}% por venta · comisión por retiro ${adv.feeBps / 100}% · cupo +${adv.creditGrowthBps / 100}% de cada venta · `,
                    `Arrives as native SOL in your wallet · alícuota ${adv.retentionBps / 100}% per sale · withdrawal fee ${adv.feeBps / 100}% · credit limit +${adv.creditGrowthBps / 100}% of each sale · `,
                  )}
                  <a className="underline" href={explorerAddress(adv.address)} target="_blank" rel="noreferrer">{tr("línea en Explorer ↗", "line on Explorer ↗")}</a>
                </p>

                {canDraw ? (
                  <form onSubmit={onDraw} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="retiro" className="sr-only">{tr("Monto a retirar en SOL", "Amount to withdraw in SOL")}</label>
                    <input id="retiro" className={inputClass} inputMode="decimal" value={drawAmount} onChange={(e) => setDrawAmount(e.target.value)} />
                    <button className={buttonClass + " sm:w-44"} disabled={drawBusy || !drawUnits || drawUnits > BigInt(avail)}>
                      {drawBusy ? tr("Firmando…", "Signing…") : tr("Retirar SOL", "Withdraw SOL")}
                    </button>
                  </form>
                ) : null}
                {canDraw && drawBusy && <p className="mt-2 text-xs font-medium text-amber-800">{signHint(drawElapsed, lang)}</p>}
                {!canDraw && (
                  <p className="mt-4 text-xs text-slate-500">
                    {store.is_mock
                      ? tr("Tienda mockup: muestra su línea pero no retira.", "Mockup store: shows its line but can't withdraw.")
                      : tr(
                          `Para retirar, conecta la wallet de esta tienda (${shortKey(store.merchant_pubkey)}).`,
                          `To withdraw, connect this store's wallet (${shortKey(store.merchant_pubkey)}).`,
                        )}
                  </p>
                )}
              </>
            )}
          </Card>

          {/* Puntaje */}
          <Card>
            <p className="text-sm font-medium text-slate-500">{tr("Puntaje de riesgo", "Risk score")}</p>
            <p key={store.updated_at} className={`pulse-up mt-1 text-4xl font-semibold tabular-nums ${scoreColor(store.risk_score)}`}>
              {store.risk_score?.toFixed(1) ?? "—"}
            </p>
            <p className="mb-4 text-xs text-slate-500">
              {tr(
                "De 0 a 100: mide qué tan sanas son tus ventas. Sube con más ventas estables y baja con reembolsos y contracargos.",
                "0 to 100: measures how healthy your sales are. It rises with more steady sales and drops with refunds and chargebacks.",
              )}
            </p>
            <FactorBars factors={store.factors} />
          </Card>

          {/* Simular */}
          <Card className="lg:col-span-2">
            <h2 className="font-semibold text-slate-900">{tr("Simular venta", "Simulate sale")}</h2>
            <p className="mt-1 text-sm text-slate-600">
              {tr(
                "Se firma en el servidor como la notificación de un medio de cobro (por ejemplo, una pasarela de pagos) y pasa por el mismo camino verificado. Las ventas aprobadas se registran en Solana; reembolsos y contracargos solo bajan el puntaje.",
                "It's signed on the server like a notification from a payment method (for example, a payment gateway) and goes through the same verified path. Approved sales are recorded on Solana; refunds and chargebacks only lower the score.",
              )}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <div className="sm:w-36">
                <label htmlFor="monto" className="text-xs text-slate-500">{tr("Monto (S/)", "Amount (S/)")}</label>
                <input id="monto" className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="flex-1">
                <p className="text-xs text-slate-500">{tr("Tipo", "Type")}</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                  {(Object.keys(KIND_LABEL) as SaleRow["kind"][]).map((k) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() => setKind(k)}
                      className={`rounded-lg px-2 py-1.5 text-sm ${kind === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}
                    >
                      {k === "approved" ? tr("Aprobada", "Approved") : KIND_LABEL[k].label[lang]}
                    </button>
                  ))}
                </div>
              </div>
              <button
                className={buttonClass + " self-end sm:w-40"}
                onClick={() => simulate()}
                disabled={Boolean(simBusy) || store.decision === "rejected" || !(Number(amount) > 0)}
              >
                {simBusy === "sale" ? tr("Verificando…", "Verifying…") : tr("Simular", "Simulate")}
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-sm">
              <span className="self-center text-xs text-slate-500">{tr("Probar protecciones:", "Test protections:")}</span>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50" disabled={Boolean(simBusy) || store.decision === "rejected"} onClick={() => simulate("duplicate")}>
                {simBusy === "duplicate" ? tr("Enviando…", "Sending…") : tr("Enviar pago duplicado", "Send duplicate payment")}
              </button>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50" disabled={Boolean(simBusy) || store.decision === "rejected"} onClick={() => simulate("bad_signature")}>
                {simBusy === "bad_signature" ? tr("Enviando…", "Sending…") : tr("Enviar firma falsa", "Send fake signature")}
              </button>
            </div>
          </Card>

          {/* Historial */}
          <div className="grid grid-cols-2 gap-3">
            <Stat
              label={tr("Ventas 30 días", "Sales, 30 days")}
              value={pen(Number(m.volume_30d_pen ?? 0), lang)}
              hint={tr(`${m.orders_30d ?? 0} ventas`, `${m.orders_30d ?? 0} sales`)}
            />
            <Stat label={tr("Ventas 90 días", "Sales, 90 days")} value={m.approved_90d ?? 0} />
            <Stat label={tr("Reembolsos", "Refunds")} value={m.refunds_90d ?? 0} hint={`${((m.refund_rate ?? 0) * 100).toFixed(1)}%`} />
            <Stat label={tr("Contracargos", "Chargebacks")} value={m.chargebacks_90d ?? 0} hint={`${((m.chargeback_rate ?? 0) * 100).toFixed(2)}%`} />
          </div>

          <Card className="lg:col-span-3 overflow-hidden p-0">
            <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">{tr("Historial reciente", "Recent history")}</div>
            <p className="px-5 pt-2 text-xs text-slate-500">{tr("Tus ventas (simuladas). Las aprobadas tienen un recibo en Solana.", "Your (simulated) sales. Approved ones have a receipt on Solana.")}</p>
            <ul className="divide-y divide-slate-100 text-sm">
              {sales.length === 0 && <li className="px-5 py-4 text-slate-500">{tr("Sin ventas todavía.", "No sales yet.")}</li>}
              {sales.map((s) => (
                <li key={s.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 ${s.id === freshSale ? "row-in" : ""}`}>
                  <span className={`w-24 font-medium ${KIND_LABEL[s.kind].cls}`}>{KIND_LABEL[s.kind].label[lang]}</span>
                  <span className="w-24 tabular-nums text-slate-900">{pen(Number(s.amount_pen), lang)}</span>
                  <span className="text-xs text-slate-500">{s.source === "history" ? tr("historial", "history") : tr("en vivo", "live")} · {timeAgo(s.occurred_at, lang)}</span>
                  <span className="ml-auto text-xs">
                    {s.tx_signature ? (
                      <a className="text-teal-800 underline" href={explorerTx(s.tx_signature)} target="_blank" rel="noreferrer">Explorer ↗</a>
                    ) : s.source === "live" && s.kind !== "approved" ? (
                      <span className="text-slate-400">{tr("fuera de la cadena", "off-chain")}</span>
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
