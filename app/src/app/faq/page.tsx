import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/ui";

export const metadata: Metadata = {
  title: "Preguntas frecuentes · Alícuota",
  description: "Respuestas simples sobre Alícuota: qué es, cómo invertir, cómo funciona tu tienda y cómo protegemos las ventas.",
};

type QA = { q: string; a: React.ReactNode };

const FAUCET = (
  <a className="font-medium text-teal-800 underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
    faucet.solana.com
  </a>
);

const SECTIONS: { title: string; items: QA[] }[] = [
  {
    title: "General",
    items: [
      {
        q: "¿Qué es Alícuota?",
        a: "Una línea de crédito para tiendas que crece con cada venta verificada y se paga sola con un porcentaje de cada venta. La financia un fondo común de inversores en Solana.",
      },
      {
        q: "¿Es dinero real?",
        a: "No. Todo funciona en Solana devnet, la red de prueba. El SOL de devnet no tiene valor, y la tasa 1 SOL = US$ 500 es simbólica.",
      },
      {
        q: "¿Qué wallet necesito?",
        a: "Phantom (o Solflare) en modo Solana Devnet. Otras wallets pueden no ser compatibles con Solana.",
      },
      {
        q: "¿Cómo consigo SOL de prueba?",
        a: <>En {FAUCET}: eliges Devnet y pegas tu dirección. Tiene límites de uso; si te bloquea, espera unas horas.</>,
      },
    ],
  },
  {
    title: "Inversores",
    items: [
      {
        q: "¿Dónde queda mi dinero?",
        a: "En la bóveda del fondo, una cuenta del programa. Nadie la controla a mano: solo sale por las reglas del programa.",
      },
      {
        q: "¿Qué es el “Token desconocido” en Phantom?",
        a: "Es tu comprobante de participación del fondo. Al retirar, lo cambias por SOL al valor del momento.",
      },
      {
        q: "¿Cómo gano?",
        a: "Cada tienda paga una comisión del 5 % al retirar. Esa comisión sube el valor de cada participación.",
      },
      {
        q: "¿Por qué no puedo retirar todo?",
        a: "Parte del fondo está prestada a tiendas. Puedes retirar la liquidez disponible, y el resto vuelve con sus ventas.",
      },
      {
        q: "¿Puedo perder?",
        a: "Sí: si una tienda no paga, el fondo pierde. En esta demo el valor del fondo todavía no descuenta los impagos.",
      },
    ],
  },
  {
    title: "Tiendas",
    items: [
      {
        q: "¿Qué es “dar de alta” mi tienda?",
        a: "Registrarla en Alícuota con tu wallet. La tienda sigue siendo tuya; solo tu wallet puede retirar.",
      },
      {
        q: "¿Cómo se calcula mi puntaje?",
        a: "Con volumen, frecuencia, estabilidad, reembolsos y contracargos de los últimos 90 días (en la demo, un historial simulado).",
      },
      {
        q: "¿Cómo pago mi deuda?",
        a: "Sola: cada venta verificada descuenta un porcentaje (la alícuota) de tu deuda y sube tu cupo.",
      },
      {
        q: "¿Puedo ser tienda e inversor a la vez?",
        a: "Sí, con la misma wallet. Son roles independientes y la comisión que pagas como tienda se reparte entre todos los inversores.",
      },
    ],
  },
  {
    title: "Seguridad",
    items: [
      {
        q: "¿Cómo evitan ventas falsas?",
        a: "Con tres capas: firma HMAC del webhook, un registro único por pago en la base de datos y un recibo por pago en Solana.",
      },
      {
        q: "¿Qué es simulado?",
        a: "Las ventas y su historial, la tasa SOL/US$ y el oráculo (centralizado). El programa, los movimientos de SOL y las reglas anti-fraude son reales.",
      },
      {
        q: "Me sale “Blockhash not found” o “la transacción venció”",
        a: "La red de prueba tardó. Vuelve a intentarlo y aprueba en Phantom sin demorar.",
      },
    ],
  },
];

export default function Page() {
  return (
    <>
      <PageTitle title="Preguntas frecuentes" subtitle="Todo lo que necesitas saber, en simple." />

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Secciones">
        {SECTIONS.map((s) => (
          <a key={s.title} href={`#${s.title.toLowerCase()}`} className="rounded-full bg-white px-3 py-1 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
            {s.title}
          </a>
        ))}
      </nav>

      <div className="space-y-8">
        {SECTIONS.map((s) => (
          <section key={s.title} id={s.title.toLowerCase()} className="scroll-mt-20">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">{s.title}</h2>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {s.items.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium text-slate-900 hover:bg-slate-50">
                    {item.q}
                    <span aria-hidden className="text-slate-400 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <div className="px-5 pb-4 text-sm leading-relaxed text-slate-600">{item.a}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <p className="mt-8 text-sm text-slate-600">
        ¿Listo para probar?{" "}
        <Link className="font-medium text-teal-800 underline" href="/inversor">Invierte</Link> o{" "}
        <Link className="font-medium text-teal-800 underline" href="/tienda/alta">da de alta tu tienda</Link>.
      </p>
    </>
  );
}
