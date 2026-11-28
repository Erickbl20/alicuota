"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DecisionBadge, scoreColor } from "@/components/Score";
import { Card, Notice } from "@/components/ui";
import { explorerTx } from "@/lib/config";
import { db, fetchAllAdvances, listStores, type StoreRow } from "@/lib/data";
import { pen, sol, timeAgo } from "@/lib/format";
import { outstanding, type AdvanceData, type Payment } from "@/lib/types";
import { useLang } from "@/i18n/client";

/** Tabla de tiendas (lineas leidas de Solana). `mockOnly` muestra solo las tiendas de ejemplo, sin feed. */
export default function InvestorStores({ mockOnly = false }: { mockOnly?: boolean }) {
  const { connection } = useConnection();
  const { lang, tr } = useLang();
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [lines, setLines] = useState<Map<string, AdvanceData>>(new Map());
  const [feed, setFeed] = useState<(Payment & { store_name?: string })[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLines = useCallback(async () => {
    try {
      setLines(await fetchAllAdvances(connection));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("No se pudieron leer las líneas", "Couldn't read the credit lines"));
    }
  }, [connection, tr]);

  useEffect(() => {
    let alive = true;
    listStores()
      .then((s) => alive && setStores(mockOnly ? s.filter((x) => x.is_mock) : s))
      .catch((e) => alive && setError(e.message));
    db()
      .from("payments")
      .select("*")
      .eq("status", "verified")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => alive && setFeed((data ?? []) as Payment[]));

    const ch = db()
      .channel("inversor")
      .on("postgres_changes", { event: "*", schema: "public", table: "stores" }, (msg) => {
        const row = msg.new as StoreRow;
        if (!row?.id || (mockOnly && !row.is_mock)) return;
        setStores((prev) => {
          if (row.decision === "archived") return prev.filter((s) => s.id !== row.id);
          const i = prev.findIndex((s) => s.id === row.id);
          if (i === -1) return [...prev, row];
          const next = [...prev];
          next[i] = row;
          return next;
        });
      })
      // El oraculo marca el pago como "verified" al registrarlo en Solana.
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "payments" }, (msg) => {
        const p = msg.new as Payment;
        if (p.status !== "verified") return;
        setFresh(p.id);
        setFeed((prev) => [p, ...prev.filter((x) => x.id !== p.id)].slice(0, 20));
        setTimeout(loadLines, 1_500);
      })
      .subscribe();

    return () => {
      alive = false;
      db().removeChannel(ch);
    };
  }, [loadLines, mockOnly]);

  useEffect(() => {
    const first = setTimeout(loadLines, 0);
    const t = setInterval(loadLines, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [loadLines]);

  const nameOf = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  // Solo ventas de tiendas del fondo actual (las del fondo anterior quedan archivadas).
  const visibleFeed = feed.filter((p) => stores.some((s) => s.id === p.store_id));

  return (
    <div className="mt-8 space-y-6">
      {error && <Notice kind="error">{error}</Notice>}

      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="font-semibold text-slate-900">{mockOnly ? tr("Tiendas de ejemplo (mockup)", "Sample stores (mockup)") : tr("Tiendas del fondo", "Pool stores")}</h2>
          <Link href="/tienda/crear" className="text-sm text-teal-800 hover:underline">{tr("+ Crear tienda", "+ Create store")}</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">{tr("Tienda", "Store")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Puntaje", "Score")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Línea", "Credit line")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Deuda", "Debt")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Pagado", "Repaid")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Reembolsos", "Refunds")}</th>
                <th className="px-4 py-2.5 font-medium">{tr("Contracargos", "Chargebacks")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stores.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">{tr("Sin tiendas todavía.", "No stores yet.")}</td></tr>
              )}
              {stores.map((s) => {
                const line = lines.get(s.merchant_pubkey);
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <Link href={`/tienda?store=${s.id}`} className="font-medium text-slate-900 hover:underline">{s.name}</Link>
                      <div className="mt-0.5 flex items-center gap-2">
                        <DecisionBadge decision={s.decision} />
                        {s.is_mock && <span className="text-xs text-slate-400">mockup</span>}
                      </div>
                    </td>
                    <td className={`px-4 py-3 text-lg font-semibold tabular-nums ${scoreColor(s.risk_score)}`}>
                      {s.risk_score?.toFixed(1) ?? "—"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{line ? sol(line.creditLimit, lang) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{line ? sol(outstanding(line), lang) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{line ? sol(line.repaid, lang) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.metrics?.refunds_90d ?? 0}
                      <span className="ml-1 text-xs text-slate-400">({((s.metrics?.refund_rate ?? 0) * 100).toFixed(1)}%)</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.metrics?.chargebacks_90d ?? 0}
                      <span className="ml-1 text-xs text-slate-400">({((s.metrics?.chargeback_rate ?? 0) * 100).toFixed(2)}%)</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
          {tr(
            "Línea, deuda y pagado se leen de Solana. Puntaje, reembolsos y contracargos vienen del historial (fuera de la cadena).",
            "Credit line, debt and repaid are read from Solana. Score, refunds and chargebacks come from the history (off-chain).",
          )}
        </p>
      </Card>

      {!mockOnly && (
      <Card className="overflow-hidden p-0">
        <div className="border-b border-slate-200 px-5 py-3">
          <h2 className="font-semibold text-slate-900">{tr("Ventas registradas en Solana", "Sales recorded on Solana")}</h2>
        </div>
        <ul className="divide-y divide-slate-100 text-sm">
          {visibleFeed.length === 0 && <li className="px-5 py-4 text-slate-500">{tr("Sin ventas registradas todavía.", "No sales recorded yet.")}</li>}
          {visibleFeed.map((p) => (
            <li key={p.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 ${p.id === fresh ? "row-in" : ""}`}>
              <span className="w-40 truncate font-medium text-slate-900">{nameOf(p.store_id)}</span>
              <span className="w-20 tabular-nums">{pen(Number(p.amount_pen), lang)}</span>
              <span className="w-32 tabular-nums text-emerald-700">+{Number(p.retained_usdc).toFixed(4)} SOL</span>
              <span className="text-xs text-slate-500">{timeAgo(p.created_at, lang)}</span>
              {p.tx_signature && (
                <a className="ml-auto text-xs text-teal-800 underline" href={explorerTx(p.tx_signature)} target="_blank" rel="noreferrer">
                  Explorer ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      </Card>
      )}
    </div>
  );
}
