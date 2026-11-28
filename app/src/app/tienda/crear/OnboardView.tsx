"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useState } from "react";
import { DecisionBadge, FactorBars, scoreColor } from "@/components/Score";
import { Card, Notice, PageTitle, buttonClass, inputClass } from "@/components/ui";
import { explorerTx } from "@/lib/config";
import { useLang } from "@/i18n/client";
import { callFunction } from "@/lib/data";
import { shortKey } from "@/lib/format";

type Result = {
  store_id: string;
  profile: string;
  score: number;
  factors: Record<string, number>;
  decision: "approved" | "rejected";
  credit_limit_sol?: number;
  max_credit_limit_sol?: number;
  retention_bps?: number;
  signature?: string;
};

const PROFILES = [
  { value: "buena", label: "Buena", hint: "Mucho volumen, estable, pocos reembolsos", labelEn: "Good", hintEn: "High volume, stable, few refunds" },
  { value: "normal", label: "Normal", hint: "Volumen medio, algo irregular", labelEn: "Average", hintEn: "Medium volume, somewhat irregular" },
  { value: "mala", label: "Mala", hint: "Poco volumen, volátil, muchos contracargos", labelEn: "Poor", hintEn: "Low volume, volatile, many chargebacks" },
  { value: "azar", label: "Al azar", hint: "Que lo decida la suerte", labelEn: "Random", hintEn: "Let luck decide" },
];

export default function OnboardView() {
  const { publicKey } = useWallet();
  const { tr } = useLang();
  const [name, setName] = useState("");
  const [profile, setProfile] = useState("buena");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await callFunction<Result>("onboard-store", { name, wallet: publicKey.toBase58(), profile }));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("No se pudo crear la tienda", "Could not create the store"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle
        title={tr("Crear tienda", "Create store")}
        subtitle={tr(
          "Crea tu tienda con tu wallet: conectamos tu historial de pagos, calculamos tu puntaje y, si apruebas, abrimos tu línea en Solana.",
          "Create your store with your wallet: we connect your payment history, calculate your score and, if you pass, open your credit line on Solana.",
        )}
      />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label htmlFor="nombre" className="block text-sm font-medium text-slate-700">
                {tr("Nombre de la tienda", "Store name")}
              </label>
              <input
                id="nombre"
                className={inputClass + " mt-1"}
                value={name}
                maxLength={60}
                placeholder={tr("Ej. Kawsay Hogar", "E.g. Kawsay Hogar")}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <p className="text-sm font-medium text-slate-700">{tr("Wallet de la tienda (devnet)", "Store wallet (devnet)")}</p>
              <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-800">
                {publicKey ? shortKey(publicKey.toBase58(), 6) : tr("Conecta Phantom arriba a la derecha", "Connect Phantom at the top right")}
              </p>
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-slate-700">{tr("Historial de ventas simulado (90 días)", "Simulated sales history (90 days)")}</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {PROFILES.map((p) => (
                  <label
                    key={p.value}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-sm ${
                      profile === p.value ? "border-teal-600 bg-teal-50" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="perfil"
                      value={p.value}
                      checked={profile === p.value}
                      onChange={() => setProfile(p.value)}
                      className="sr-only"
                    />
                    <span className="font-medium text-slate-900">{tr(p.label, p.labelEn)}</span>
                    <span className="block text-xs text-slate-500">{tr(p.hint, p.hintEn)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {error && <Notice kind="error">{error}</Notice>}

            <button className={buttonClass + " w-full"} disabled={busy || !publicKey || name.trim().length < 2}>
              {busy
                ? tr("Analizando 90 días de ventas…", "Analyzing 90 days of sales…")
                : !publicKey
                  ? tr("Conecta tu wallet", "Connect your wallet")
                  : tr("Crear tienda", "Create store")}
            </button>
            <p className="text-xs text-slate-500">
              {tr(
                "Demo: el historial se genera al azar según el perfil. Si apruebas, te enviamos 0,01 SOL de devnet para comisiones.",
                "Demo: the history is randomly generated based on the profile. If you pass, we send you 0.01 devnet SOL for fees.",
              )}
            </p>
          </form>
        </Card>

        <Card>
          {!result ? (
            <div className="text-sm text-slate-600">
              <h2 className="font-semibold text-slate-900">{tr("Cómo calculamos tu puntaje", "How we calculate your score")}</h2>
              <ul className="mt-3 space-y-1.5">
                <li>• {tr(<><b>Volumen</b> de ventas de los últimos 30 días (25 %)</>, <>Sales <b>volume</b> over the last 30 days (25%)</>)}</li>
                <li>• {tr(<><b>Frecuencia</b>: ventas por día (15 %)</>, <><b>Frequency</b>: sales per day (15%)</>)}</li>
                <li>• {tr(<><b>Estabilidad</b> semana a semana (15 %)</>, <>Week-over-week <b>stability</b> (15%)</>)}</li>
                <li>• {tr(<>Tasa de <b>reembolsos</b> (20 %)</>, <><b>Refund</b> rate (20%)</>)}</li>
                <li>• {tr(<>Tasa de <b>contracargos</b> (25 %)</>, <><b>Chargeback</b> rate (25%)</>)}</li>
              </ul>
              <p className="mt-3">
                {tr(
                  "80 o más: cupo alto · 50 a 79: cupo inicial · menos de 50: rechazada.",
                  "80 or more: high credit limit · 50 to 79: starter credit limit · below 50: rejected.",
                )}
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">{tr("Resultado", "Result")}</h2>
                <DecisionBadge decision={result.decision} />
              </div>
              <p className={`mt-2 text-5xl font-semibold tabular-nums ${scoreColor(result.score)}`}>
                {result.score.toFixed(1)}
              </p>
              <p className="text-xs text-slate-500">
                {tr("Puntaje de riesgo · perfil", "Risk score · profile")}{" "}
                {tr(result.profile, PROFILES.find((p) => p.value === result.profile)?.labelEn.toLowerCase() ?? result.profile)}
              </p>
              <div className="mt-4">
                <FactorBars factors={result.factors} />
              </div>
              {result.decision === "approved" ? (
                <div className="mt-5 space-y-2 text-sm">
                  <p>
                    {tr(
                      <>
                        Línea abierta: <b>{result.credit_limit_sol} SOL</b> (crece hasta {result.max_credit_limit_sol} SOL; simbólico ≈ US$ {((result.credit_limit_sol ?? 0) * 500).toLocaleString("es-PE")}) ·
                        alícuota {(result.retention_bps ?? 0) / 100}% por venta.
                      </>,
                      <>
                        Credit line opened: <b>{result.credit_limit_sol} SOL</b> (grows up to {result.max_credit_limit_sol} SOL; symbolic ≈ US$ {((result.credit_limit_sol ?? 0) * 500).toLocaleString("en-US")}) ·
                        alícuota {(result.retention_bps ?? 0) / 100}% per sale.
                      </>,
                    )}
                  </p>
                  {result.signature && (
                    <a className="text-teal-800 underline" href={explorerTx(result.signature)} target="_blank" rel="noreferrer">
                      {tr("Ver la apertura en Solana Explorer ↗", "View the opening on Solana Explorer ↗")}
                    </a>
                  )}
                  <div>
                    <Link href={`/tienda?store=${result.store_id}`} className={buttonClass + " mt-2"}>
                      {tr("Ir a mi tienda", "Go to my store")}
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-sm text-red-800">
                  {tr(
                    "No abrimos línea: el historial muestra demasiado riesgo. Puedes volver a intentar con más ventas y menos contracargos.",
                    "We didn't open a credit line: the history shows too much risk. You can try again with more sales and fewer chargebacks.",
                  )}
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
