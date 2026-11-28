"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useState } from "react";
import { DecisionBadge, FactorBars, scoreColor } from "@/components/Score";
import { Card, Notice, PageTitle, buttonClass, inputClass } from "@/components/ui";
import { explorerTx } from "@/lib/config";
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
  { value: "buena", label: "Buena", hint: "Mucho volumen, estable, pocos reembolsos" },
  { value: "normal", label: "Normal", hint: "Volumen medio, algo irregular" },
  { value: "mala", label: "Mala", hint: "Poco volumen, volátil, muchos contracargos" },
  { value: "azar", label: "Al azar", hint: "Que lo decida la suerte" },
];

export default function OnboardView() {
  const { publicKey } = useWallet();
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
      setError(err instanceof Error ? err.message : "No se pudo dar de alta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle
        title="Alta de tienda"
        subtitle="Conectamos tu historial de pagos, calculamos tu puntaje y, si apruebas, abrimos tu línea en Solana."
      />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label htmlFor="nombre" className="block text-sm font-medium text-slate-700">
                Nombre de la tienda
              </label>
              <input
                id="nombre"
                className={inputClass + " mt-1"}
                value={name}
                maxLength={60}
                placeholder="Ej. Kawsay Hogar"
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <p className="text-sm font-medium text-slate-700">Wallet de la tienda (devnet)</p>
              <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-800">
                {publicKey ? shortKey(publicKey.toBase58(), 6) : "Conecta Phantom arriba a la derecha"}
              </p>
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-slate-700">Historial de ventas simulado (90 días)</legend>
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
                    <span className="font-medium text-slate-900">{p.label}</span>
                    <span className="block text-xs text-slate-500">{p.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {error && <Notice kind="error">{error}</Notice>}

            <button className={buttonClass + " w-full"} disabled={busy || !publicKey || name.trim().length < 2}>
              {busy ? "Analizando 90 días de ventas…" : !publicKey ? "Conecta tu wallet" : "Dar de alta"}
            </button>
            <p className="text-xs text-slate-500">
              Demo: el historial se genera al azar según el perfil. Si apruebas, te enviamos 0,01 SOL de
              devnet para comisiones.
            </p>
          </form>
        </Card>

        <Card>
          {!result ? (
            <div className="text-sm text-slate-600">
              <h2 className="font-semibold text-slate-900">Cómo calculamos tu puntaje</h2>
              <ul className="mt-3 space-y-1.5">
                <li>• <b>Volumen</b> de ventas de los últimos 30 días (25 %)</li>
                <li>• <b>Frecuencia</b>: ventas por día (15 %)</li>
                <li>• <b>Estabilidad</b> semana a semana (15 %)</li>
                <li>• Tasa de <b>reembolsos</b> (20 %)</li>
                <li>• Tasa de <b>contracargos</b> (25 %)</li>
              </ul>
              <p className="mt-3">80 o más: cupo alto · 50 a 79: cupo inicial · menos de 50: rechazada.</p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Resultado</h2>
                <DecisionBadge decision={result.decision} />
              </div>
              <p className={`mt-2 text-5xl font-semibold tabular-nums ${scoreColor(result.score)}`}>
                {result.score.toFixed(1)}
              </p>
              <p className="text-xs text-slate-500">Puntaje de riesgo · perfil {result.profile}</p>
              <div className="mt-4">
                <FactorBars factors={result.factors} />
              </div>
              {result.decision === "approved" ? (
                <div className="mt-5 space-y-2 text-sm">
                  <p>
                    Línea abierta: <b>{result.credit_limit_sol} SOL</b> (crece hasta {result.max_credit_limit_sol} SOL; simbólico ≈ US$ {((result.credit_limit_sol ?? 0) * 500).toLocaleString("es-PE")}) ·
                    alícuota {(result.retention_bps ?? 0) / 100}% por venta.
                  </p>
                  {result.signature && (
                    <a className="text-teal-800 underline" href={explorerTx(result.signature)} target="_blank" rel="noreferrer">
                      Ver la apertura en Solana Explorer ↗
                    </a>
                  )}
                  <div>
                    <Link href={`/tienda?store=${result.store_id}`} className={buttonClass + " mt-2"}>
                      Ir a mi tienda
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-sm text-red-800">
                  No abrimos línea: el historial muestra demasiado riesgo. Puedes volver a intentar con más ventas
                  y menos contracargos.
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
