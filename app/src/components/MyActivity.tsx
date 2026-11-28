"use client";

import { useEffect, useState } from "react";
import { ACTIVITY_LABEL, fetchActivity, syncActivity, type ActivityKind, type ActivityRow } from "@/lib/activity";
import { explorerTx } from "@/lib/config";
import { db } from "@/lib/data";
import { useLang } from "@/i18n/client";
import { fromUnits, sol, symbolic } from "@/lib/format";
import { Card } from "./ui";

const dateFmtEs = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });
const dateFmtEn = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

/**
 * "Mi actividad": movimientos de la wallet verificados en la cadena.
 * Al montar, sincroniza las ultimas transacciones de la wallet (recupera historial previo).
 */
export function MyActivity({
  wallet,
  kinds,
  refreshKey = 0,
  onRows,
}: {
  wallet: string;
  kinds: ActivityKind[];
  refreshKey?: number;
  onRows?: (rows: ActivityRow[]) => void;
}) {
  const { lang, tr } = useLang();
  const dateFmt = lang === "en" ? dateFmtEn : dateFmtEs;
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    let alive = true;
    const list = kindsKey.split(",") as ActivityKind[];
    const load = () =>
      fetchActivity(wallet, list)
        .then((r) => {
          if (!alive) return;
          setRows(r);
          onRows?.(r);
        })
        .catch(() => alive && setRows([]));
    load();
    // Recupera movimientos anteriores (p. ej. hechos antes de existir el historial) y recarga.
    syncActivity(wallet).then(load);

    const ch = db()
      .channel(`activity-${wallet}-${kindsKey}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity", filter: `wallet=eq.${wallet}` }, (msg) => {
        const row = msg.new as ActivityRow;
        if (!list.includes(row.kind)) return;
        setFresh(row.id);
        load();
      })
      .subscribe();
    return () => {
      alive = false;
      db().removeChannel(ch);
    };
    // onRows se omite a proposito: solo informa al padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, kindsKey, refreshKey]);

  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-slate-200 px-5 py-3">
        <h2 className="font-semibold text-slate-900">{tr("Mi actividad", "My activity")}</h2>
        <p className="text-xs text-slate-500">{tr("Cada movimiento se verifica en Solana antes de aparecer aquí.", "Every transaction is verified on Solana before it appears here.")}</p>
      </div>
      {rows === null ? (
        <p className="px-5 py-4 text-sm text-slate-500">{tr("Cargando…", "Loading…")}</p>
      ) : rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">{tr("Todavía no tienes movimientos.", "You have no activity yet.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">{tr("Fecha", "Date")}</th>
                <th className="px-5 py-2 font-medium">{tr("Tipo", "Type")}</th>
                <th className="px-5 py-2 font-medium">{tr("Monto", "Amount")}</th>
                <th className="px-5 py-2 font-medium">{tr("Equivalente (simbólico)", "Equivalent (symbolic)")}</th>
                <th className="px-5 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={r.id === fresh ? "row-in" : ""}>
                  <td className="px-5 py-2.5 text-slate-600">{dateFmt.format(new Date(r.occurred_at))}</td>
                  <td className={`px-5 py-2.5 font-medium ${ACTIVITY_LABEL[r.kind].cls}`}>
                    {tr(ACTIVITY_LABEL[r.kind].label, ACTIVITY_LABEL[r.kind].labelEn)}
                    {r.kind === "draw" && r.fee_lamports ? (
                      <span className="block text-xs font-normal text-slate-500">{tr("comisión", "fee")} {sol(r.fee_lamports, lang)}</span>
                    ) : null}
                  </td>
                  <td className="px-5 py-2.5 tabular-nums text-slate-900">
                    {r.kind === "deposit" ? "−" : "+"}
                    {sol(r.amount_lamports, lang)}
                  </td>
                  <td className="px-5 py-2.5 text-xs text-slate-500">{symbolic(fromUnits(r.amount_lamports), lang)}</td>
                  <td className="px-5 py-2.5 text-right">
                    <a className="text-xs text-teal-800 underline" href={explorerTx(r.tx_signature)} target="_blank" rel="noreferrer">
                      Explorer ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
