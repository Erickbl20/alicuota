"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { FAUCET_URL } from "@/lib/config";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

/** Pantalla sin wallet: invita a conectar Phantom (devnet) y explica como conseguir SOL de prueba. */
export function Welcome({ role }: { role: "inversor" | "tienda" }) {
  return (
    <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 to-white p-6 shadow-sm">
      <h2 className="text-xl font-semibold text-slate-900">
        Conecta tu wallet (Phantom en devnet) para {role === "inversor" ? "invertir y ver tu posición" : "ver y operar tu tienda"}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Solo verás tu propia información. Todo ocurre en la red de prueba de Solana: el SOL de devnet no tiene valor real.{" "}
        <Link className="font-medium text-teal-800 underline" href="/faq">Preguntas frecuentes</Link>
      </p>
      <div className="mt-4">
        <WalletMultiButton />
      </div>
      <ol className="mt-6 grid gap-3 text-sm text-slate-700 sm:grid-cols-3">
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">1. Instala Phantom</b>
          Crea una billetera nueva y guarda tu frase de recuperación (nunca la compartas).
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">2. Activa devnet</b>
          Configuración → Ajustes para desarrolladores → Modo Testnet → <i>Solana Devnet</i>.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">3. Pide SOL de prueba</b>
          En{" "}
          <a className="font-medium text-teal-800 underline" href={FAUCET_URL} target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>{" "}
          elige <i>Devnet</i>, pega tu dirección de Phantom y pide 1 a 5 SOL.
        </li>
      </ol>
    </section>
  );
}

const STEPS = {
  inversor: [
    ["Inviertes SOL", "Tu SOL entra a un fondo común y recibes participaciones (un comprobante en tu wallet)."],
    ["El fondo presta a tiendas", "Tiendas con ventas verificadas retiran SOL y pagan una comisión del 5 % al fondo."],
    ["Tu participación sube", "Con cada comisión sube el valor de cada participación. Retiras cuando hay liquidez, con tu ganancia."],
  ],
  tienda: [
    ["Te das de alta", "Analizamos 90 días de ventas y calculamos tu puntaje. Si apruebas, abrimos tu línea en Solana."],
    ["Retiras SOL", "Retiras hasta tu disponible y llega como SOL a tu wallet. Cada retiro tiene una comisión del 5 %."],
    ["Se paga sola", "Cada venta verificada descuenta un porcentaje (la alícuota) de tu deuda y sube tu cupo."],
  ],
} as const;

export function HowItWorks({ role }: { role: "inversor" | "tienda" }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold text-slate-900">¿Cómo funciona?</h2>
        <Link className="text-sm font-medium text-teal-800 hover:underline" href="/faq">Más preguntas →</Link>
      </div>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3">
        {STEPS[role].map(([title, text], i) => (
          <li key={title} className="text-sm text-slate-600">
            <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-800">
              {i + 1}
            </span>
            <b className="text-slate-900">{title}</b>
            <p className="mt-1">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
