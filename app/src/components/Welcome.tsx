"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useLang } from "@/i18n/client";
import { FAUCET_URL } from "@/lib/config";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

/** Pantalla sin wallet: invita a conectar Phantom (devnet) y explica como conseguir SOL de prueba. */
export function Welcome({ role }: { role: "inversor" | "tienda" }) {
  const { tr } = useLang();
  return (
    <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 to-white p-6 shadow-sm">
      <h2 className="text-xl font-semibold text-slate-900">
        {role === "inversor"
          ? tr("Conecta tu wallet (Phantom en devnet) para invertir y ver tu posición", "Connect your wallet (Phantom on devnet) to invest and see your position")
          : tr("Conecta tu wallet (Phantom en devnet) para ver y operar tu tienda", "Connect your wallet (Phantom on devnet) to view and manage your store")}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {tr(
          "Solo verás tu propia información. Todo ocurre en la red de prueba de Solana: el SOL de devnet no tiene valor real.",
          "You'll only see your own information. Everything happens on Solana's test network: devnet SOL has no real value.",
        )}{" "}
        <Link className="font-medium text-teal-800 underline" href="/faq">{tr("Preguntas frecuentes", "FAQ")}</Link>
      </p>
      <div className="mt-4">
        <WalletMultiButton />
      </div>
      <ol className="mt-6 grid gap-3 text-sm text-slate-700 sm:grid-cols-3">
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">{tr("1. Instala Phantom", "1. Install Phantom")}</b>
          {tr(
            "Crea una billetera nueva y guarda tu frase de recuperación (nunca la compartas).",
            "Create a new wallet and store your recovery phrase safely (never share it).",
          )}
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">{tr("2. Activa devnet", "2. Enable devnet")}</b>
          {tr(
            "Configuración → Ajustes para desarrolladores → Modo Testnet → ",
            "Settings → Developer Settings → Testnet Mode → ",
          )}
          <i>Solana Devnet</i>.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="block text-slate-900">{tr("3. Pide SOL de prueba", "3. Get test SOL")}</b>
          {tr("En", "At")}{" "}
          <a className="font-medium text-teal-800 underline" href={FAUCET_URL} target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>{" "}
          {tr(
            <>elige <i>Devnet</i>, pega tu dirección de Phantom y pide 1 a 5 SOL.</>,
            <>choose <i>Devnet</i>, paste your Phantom address and request 1 to 5 SOL.</>,
          )}
        </li>
      </ol>
    </section>
  );
}

type Steps = Record<"inversor" | "tienda", [string, string][]>;

const STEPS_ES: Steps = {
  inversor: [
    ["Inviertes SOL", "Tu SOL entra a un fondo común y recibes participaciones (un comprobante en tu wallet)."],
    ["El fondo presta a tiendas", "Tiendas con ventas verificadas retiran SOL y pagan una comisión del 5 % al fondo."],
    ["Tu participación sube", "Con cada comisión sube el valor de cada participación. Retiras cuando hay liquidez, con tu ganancia."],
  ],
  tienda: [
    ["Creas tu tienda", "Analizamos 90 días de ventas y calculamos tu puntaje. Si apruebas, abrimos tu línea en Solana."],
    ["Retiras SOL", "Retiras hasta tu disponible y llega como SOL a tu wallet. Cada retiro tiene una comisión del 5 %."],
    ["Se paga sola", "Cada venta verificada descuenta un porcentaje (la alícuota) de tu deuda y sube tu cupo."],
  ],
};

const STEPS_EN: Steps = {
  inversor: [
    ["You invest SOL", "Your SOL goes into a shared pool and you receive shares (a receipt in your wallet)."],
    ["The pool lends to stores", "Stores with verified sales withdraw SOL and pay a 5% fee to the pool."],
    ["Your shares grow", "Every fee raises the value of each share. Withdraw whenever there's liquidity, with your earnings."],
  ],
  tienda: [
    ["You create your store", "We analyze 90 days of sales and compute your score. If approved, we open your credit line on Solana."],
    ["You withdraw SOL", "Withdraw up to your available amount and receive it as SOL in your wallet. Each withdrawal has a 5% fee."],
    ["It repays itself", "Each verified sale deducts a percentage (the alícuota) from your debt and raises your credit limit."],
  ],
};

export function HowItWorks({ role }: { role: "inversor" | "tienda" }) {
  const { tr } = useLang();
  const steps = tr(STEPS_ES, STEPS_EN)[role];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold text-slate-900">{tr("¿Cómo funciona?", "How does it work?")}</h2>
        <Link className="text-sm font-medium text-teal-800 hover:underline" href="/faq">{tr("Más preguntas →", "More questions →")}</Link>
      </div>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3">
        {steps.map(([title, text], i) => (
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
