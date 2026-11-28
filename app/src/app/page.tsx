import Image from "next/image";
import Link from "next/link";
import { getTr } from "@/i18n/server";

export default async function Home() {
  const { tr } = await getTr();

  const steps = [
    {
      n: "1",
      title: tr("Conecta tus ventas", "Connect your sales"),
      text: tr(
        "Desde tu pasarela de pagos, tu tienda online o tu POS. Cada venta llega firmada y se verifica antes de contar: nadie puede inventar ventas.",
        "From your payment gateway, online store or POS. Every sale arrives signed and is verified before it counts: nobody can fake sales.",
      ),
    },
    {
      n: "2",
      title: tr("Tu línea de crédito crece sola", "Your credit line grows on its own"),
      text: tr(
        "Con cada pago verificado sube tu cupo en SOL. Retiras cuando quieras, total o parcial.",
        "Each verified payment raises your SOL credit limit. Withdraw whenever you want, in full or in part.",
      ),
    },
    {
      n: "3",
      title: tr("Se paga sola", "It repays itself"),
      text: tr(
        "Un porcentaje de cada venta (la alícuota) devuelve el crédito al fondo. Sin cuotas fijas ni trámites.",
        "A percentage of each sale (the alícuota) pays the credit back to the pool. No fixed installments, no paperwork.",
      ),
    },
  ];

  return (
    <div className="space-y-12">
      <section className="grid items-center gap-8 pt-4 sm:pt-10 md:grid-cols-[1fr_auto]">
        <div>
        <p className="text-sm font-medium text-teal-700">
          {tr("Crédito basado en ventas verificadas, cobres con lo que cobres", "Credit based on verified sales, however you get paid")}
        </p>
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          {tr(
            "Los bancos usan tus ventas para darte crédito cada varios meses. Alícuota lo hace en cada venta.",
            "Banks use your sales to give you credit every few months. Alícuota does it on every sale.",
          )}
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">
          {tr(
            "Una línea de crédito para tiendas, sin importar con qué cobren, financiada por un fondo de inversores en SOL sobre Solana. Todo queda registrado en la cadena.",
            "A credit line for stores, no matter how they get paid, funded by an investor pool in SOL on Solana. Everything is recorded on-chain.",
          )}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/tienda"
            className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-medium text-white hover:bg-teal-800"
          >
            {tr("Soy una tienda", "I'm a store")}
          </Link>
          <Link
            href="/inversor"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            {tr("Quiero invertir", "I want to invest")}
          </Link>
          <Link href="/demo" className="px-2 py-3 text-sm font-medium text-teal-800 hover:underline">
            {tr("Ver la demo →", "See the demo →")}
          </Link>
        </div>
        </div>
        <Image
          src="/brand/alicuota-logo-v2.png"
          alt="Alícuota"
          width={240}
          height={194}
          priority
          className="mx-auto w-40 md:w-60"
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {steps.map((s) => (
          <div key={s.n} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-50 text-sm font-semibold text-teal-800">
              {s.n}
            </span>
            <h2 className="mt-3 font-semibold text-slate-900">{s.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="text-center text-sm text-slate-600">
        <p>
          {tr(
            "Funciona con cualquier medio de cobro: pasarelas de pago, tienda online o POS.",
            "Works with any payment method: payment gateways, online stores or POS.",
          )}
        </p>
        <p className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-slate-500">{tr("Conectores en la hoja de ruta:", "Connectors on the roadmap:")}</span>
          {["Mercado Pago", "Izipay", "Niubiz", "Culqi", "Shopify"].map((c) => (
            <span key={c} className="rounded-full bg-white px-3 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
              {c}
            </span>
          ))}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <p className="font-medium text-slate-900">{tr("Qué es simulado en esta demo", "What's simulated in this demo")}</p>
        <p className="mt-1">
          {tr(
            "Las ventas son simuladas (con historial de 90 días generado según el perfil de la tienda), la conversión de soles a SOL usa una tasa simbólica fija (1 SOL = US$ 500, S/ 3,75 por dólar) y el oráculo que verifica los pagos es centralizado. El programa en Solana (devnet), los movimientos de SOL y las reglas anti-fraude son reales.",
            "Sales are simulated (with a 90-day history generated from the store's profile), the soles-to-SOL conversion uses a fixed symbolic rate (1 SOL = US$500, S/ 3.75 per dollar) and the oracle that verifies payments is centralized. The Solana program (devnet), the SOL transfers and the anti-fraud rules are real.",
          )}
        </p>
      </section>
    </div>
  );
}
