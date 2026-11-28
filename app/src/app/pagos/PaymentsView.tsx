"use client";

import { useEffect, useState } from "react";
import { Card, Notice, PageTitle, Stat } from "@/components/ui";
import { DEMO_MODE, explorerTx } from "@/lib/config";
import { pen, timeAgo } from "@/lib/format";
import { initialPayments, randomPayment } from "@/lib/mock";
import { getSupabase } from "@/lib/supabase";
import type { Payment, PaymentStatus } from "@/lib/types";

const STATUS: Record<PaymentStatus, { label: string; cls: string }> = {
  refund: { label: "Reembolso", cls: "bg-amber-50 text-amber-900 ring-amber-200" },
  chargeback: { label: "Contracargo", cls: "bg-red-50 text-red-800 ring-red-200" },
  pending: { label: "Verificando…", cls: "bg-slate-50 text-slate-700 ring-slate-200" },
  failed: { label: "Error al registrar", cls: "bg-red-50 text-red-800 ring-red-200" },
  verified: { label: "Verificado", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  duplicate: { label: "Duplicado rechazado", cls: "bg-amber-50 text-amber-900 ring-amber-200" },
  invalid_signature: { label: "Firma inválida", cls: "bg-red-50 text-red-800 ring-red-200" },
};

const MAX_ROWS = 50;

export default function PaymentsView() {
  const supabase = DEMO_MODE ? null : getSupabase();
  const useDemo = DEMO_MODE || !supabase;
  const [payments, setPayments] = useState<Payment[]>([]);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Datos: simulados o Supabase + Realtime.
  useEffect(() => {
    if (useDemo) {
      // Se genera en el cliente (no en el render) para evitar diferencias de hidratacion.
      const first = setTimeout(() => setPayments(initialPayments()), 0);
      const t = setInterval(() => {
        const p = randomPayment();
        setFreshId(p.id);
        setPayments((prev) => [p, ...prev].slice(0, MAX_ROWS));
      }, 5_000);
      return () => {
        clearTimeout(first);
        clearInterval(t);
      };
    }

    let active = true;
    supabase!
      .from("payments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError(error.message);
        else setPayments((data ?? []) as Payment[]);
      });

    const channel = supabase!
      .channel("payments-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "payments" }, (msg) => {
        const p = msg.new as Payment;
        setFreshId(p.id);
        setPayments((prev) => [p, ...prev.filter((x) => x.id !== p.id)].slice(0, MAX_ROWS));
      })
      // El oraculo inserta el pago como "pending" y lo actualiza al registrarlo en Solana.
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "payments" }, (msg) => {
        const p = msg.new as Payment;
        setPayments((prev) => prev.map((x) => (x.id === p.id ? p : x)));
      })
      .subscribe();

    return () => {
      active = false;
      supabase!.removeChannel(channel);
    };
  }, [supabase, useDemo]);

  // Refresca los "hace X s".
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 10_000);
    return () => clearInterval(t);
  }, []);

  const verified = payments.filter((p) => p.status === "verified");
  const blocked = payments.filter((p) => p.status === "duplicate" || p.status === "invalid_signature").length;
  const totalPen = verified.reduce((s, p) => s + Number(p.amount_pen), 0);
  const totalRetained = verified.reduce((s, p) => s + Number(p.retained_usdc), 0);

  return (
    <>
      <PageTitle
        title="Pagos en vivo"
        subtitle="Cada pago de Mercado Pago se verifica (firma + consulta a su API) antes de registrarse en Solana."
      />

      {!DEMO_MODE && !supabase && (
        <div className="mb-6">
          <Notice kind="warn">Supabase no está configurado; mostrando pagos simulados.</Notice>
        </div>
      )}
      {error && (
        <div className="mb-6">
          <Notice kind="error">{error}</Notice>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pagos verificados" value={verified.length} />
        <Stat label="Ventas verificadas" value={pen(totalPen)} />
        <Stat label="Alícuota cobrada" value={`${totalRetained.toFixed(2)} USDC`} />
        <Stat label="Bloqueados" value={blocked} hint="Duplicados o firma inválida" />
      </div>

      <Card className="mt-6 overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Pago MP</th>
                <th className="px-4 py-3 font-medium">Monto</th>
                <th className="px-4 py-3 font-medium">Alícuota</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Transacción</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Esperando pagos…
                  </td>
                </tr>
              )}
              {payments.map((p) => {
                const s = STATUS[p.status] ?? STATUS.verified;
                return (
                  <tr key={p.id} className={`border-b border-slate-100 last:border-0 ${p.id === freshId ? "row-in" : ""}`}>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-slate-900">#{p.mp_payment_id.split("-")[0]}</div>
                      <div className="text-xs text-slate-500">{timeAgo(p.created_at)}</div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-900">{Number(p.amount_pen) > 0 ? pen(Number(p.amount_pen)) : "—"}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-900">
                      {p.status === "verified" ? `${Number(p.retained_usdc).toFixed(2)} USDC` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>{s.label}</span>
                    </td>
                    <td className="px-4 py-3">
                      {p.tx_signature ? (
                        <a className="text-teal-800 underline" href={explorerTx(p.tx_signature)} target="_blank" rel="noreferrer">
                          Explorer ↗
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">{useDemo ? "simulado" : "—"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
