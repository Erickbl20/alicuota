import Link from "next/link";

const STEPS = [
  {
    n: "1",
    title: "Vendes con Mercado Pago",
    text: "Cada pago que recibe tu tienda se verifica con la API de Mercado Pago. Nadie puede inventar ventas.",
  },
  {
    n: "2",
    title: "Tu línea de crédito crece sola",
    text: "Con cada pago verificado sube tu cupo en SOL. Retiras cuando quieras, total o parcial.",
  },
  {
    n: "3",
    title: "Se paga sola",
    text: "Un porcentaje de cada venta (la alícuota) devuelve el crédito al fondo. Sin cuotas fijas ni trámites.",
  },
];

export default function Home() {
  return (
    <div className="space-y-12">
      <section className="pt-4 sm:pt-10">
        <p className="text-sm font-medium text-teal-700">Crédito basado en ventas verificadas</p>
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          Los bancos usan tus ventas para darte crédito cada varios meses. Alícuota lo hace en cada venta.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">
          Una línea de crédito para tiendas que cobran con Mercado Pago, financiada por un fondo de
          inversores en SOL sobre Solana. Todo queda registrado en la cadena.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/tienda"
            className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-medium text-white hover:bg-teal-800"
          >
            Soy una tienda
          </Link>
          <Link
            href="/inversor"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Quiero invertir
          </Link>
          <Link href="/pagos" className="px-2 py-3 text-sm font-medium text-teal-800 hover:underline">
            Ver pagos en vivo →
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s) => (
          <div key={s.n} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-50 text-sm font-semibold text-teal-800">
              {s.n}
            </span>
            <h2 className="mt-3 font-semibold text-slate-900">{s.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <p className="font-medium text-slate-900">Qué es simulado en esta demo</p>
        <p className="mt-1">
          Las ventas son simuladas (con historial de 90 días generado según el perfil de la tienda), la
          conversión de soles a SOL usa una tasa simbólica fija (1 SOL = US$ 500, S/ 3,75 por dólar) y el
          oráculo que verifica los pagos es centralizado. El programa en Solana (devnet), los movimientos
          de SOL y las reglas anti-fraude son reales.
        </p>
      </section>
    </div>
  );
}
