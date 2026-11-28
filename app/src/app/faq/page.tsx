import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { getTr } from "@/i18n/server";
import type { Tr } from "@/i18n/shared";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return {
    title: tr("Preguntas frecuentes · Alícuota", "FAQ · Alícuota"),
    description: tr(
      "Respuestas simples sobre Alícuota: qué es, cómo invertir, cómo funciona tu tienda y cómo protegemos las ventas.",
      "Simple answers about Alícuota: what it is, how to invest, how your store works and how we protect sales.",
    ),
  };
}

type QA = { q: string; a: React.ReactNode };

const FAUCET = (
  <a className="font-medium text-teal-800 underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
    faucet.solana.com
  </a>
);

function sections(tr: Tr): { title: string; items: QA[] }[] {
  return [
    {
      title: tr("General", "General"),
      items: [
        {
          q: tr("¿Qué es Alícuota?", "What is Alícuota?"),
          a: tr(
            "Una línea de crédito para tiendas que crece con cada venta verificada y se paga sola con un porcentaje de cada venta. La financia un fondo común de inversores en Solana.",
            "A credit line for stores that grows with every verified sale and repays itself with a percentage of each sale. It's funded by a shared pool of investors on Solana.",
          ),
        },
        {
          q: tr("¿Con qué medios de cobro funciona?", "Which payment methods does it work with?"),
          a: tr(
            "Con cualquiera que pueda avisar cada venta: pasarelas de pago, tiendas online o POS. Cada medio se conecta con un conector. En la hoja de ruta: Mercado Pago, Izipay, Niubiz, Culqi y Shopify. En esta demo las ventas son simuladas, pero pasan por el mismo camino verificado.",
            "With any of them that can notify each sale: payment gateways, online stores or POS. Each one plugs in through a connector. On the roadmap: Mercado Pago, Izipay, Niubiz, Culqi and Shopify. In this demo sales are simulated, but they go through the same verified path.",
          ),
        },
        {
          q: tr("¿Es dinero real?", "Is this real money?"),
          a: tr(
            "No. Todo funciona en Solana devnet, la red de prueba. El SOL de devnet no tiene valor, y la tasa 1 SOL = US$ 500 es simbólica.",
            "No. Everything runs on Solana devnet, the test network. Devnet SOL has no value, and the 1 SOL = US$ 500 rate is symbolic.",
          ),
        },
        {
          q: tr("¿Qué wallet necesito?", "Which wallet do I need?"),
          a: tr(
            "Phantom (o Solflare) en modo Solana Devnet. Otras wallets pueden no ser compatibles con Solana.",
            "Phantom (or Solflare) set to Solana Devnet. Other wallets may not support Solana.",
          ),
        },
        {
          q: tr("¿Cómo consigo SOL de prueba?", "How do I get test SOL?"),
          a: tr(
            <>En {FAUCET}: eliges Devnet y pegas tu dirección. Tiene límites de uso; si te bloquea, espera unas horas.</>,
            <>At {FAUCET}: pick Devnet and paste your address. It has usage limits; if it blocks you, wait a few hours.</>,
          ),
        },
      ],
    },
    {
      title: tr("Inversores", "Investors"),
      items: [
        {
          q: tr("¿Dónde queda mi dinero?", "Where does my money go?"),
          a: tr(
            "En la bóveda del fondo, una cuenta del programa. Nadie la controla a mano: solo sale por las reglas del programa.",
            "Into the pool's vault, a program account. Nobody controls it by hand: funds only leave under the program's rules.",
          ),
        },
        {
          q: tr("¿Qué es el “Token desconocido” en Phantom?", "What is the “Unknown token” in Phantom?"),
          a: tr(
            "Es tu comprobante de participación del fondo. Al retirar, lo cambias por SOL al valor del momento.",
            "It's your receipt for your pool shares. When you withdraw, you exchange it for SOL at the current value.",
          ),
        },
        {
          q: tr("¿Cómo gano?", "How do I earn?"),
          a: tr(
            "Cada tienda paga una comisión del 5 % al retirar. Esa comisión sube el valor de cada participación.",
            "Each store pays a 5% fee when it draws funds. That fee raises the value of every share.",
          ),
        },
        {
          q: tr("¿Por qué no puedo retirar todo?", "Why can't I withdraw everything?"),
          a: tr(
            "Parte del fondo está prestada a tiendas. Puedes retirar la liquidez disponible, y el resto vuelve con sus ventas.",
            "Part of the pool is lent out to stores. You can withdraw the available liquidity, and the rest comes back with their sales.",
          ),
        },
        {
          q: tr("¿Puedo perder?", "Can I lose money?"),
          a: tr(
            "Sí: si una tienda no paga, el fondo pierde. En esta demo el valor del fondo todavía no descuenta los impagos.",
            "Yes: if a store doesn't repay, the pool takes the loss. In this demo the pool's value doesn't yet account for defaults.",
          ),
        },
      ],
    },
    {
      title: tr("Tiendas", "Stores"),
      items: [
        {
          q: tr("¿Qué significa crear mi tienda?", "What does creating my store mean?"),
          a: tr(
            "Registrarla en Alícuota con tu wallet: analizamos su historial, calculamos su puntaje y, si aprueba, abrimos su línea. La tienda sigue siendo tuya; solo tu wallet puede retirar.",
            "Registering it on Alícuota with your wallet: we analyze its history, calculate its score and, if it qualifies, open its credit line. The store is still yours; only your wallet can draw funds.",
          ),
        },
        {
          q: tr("¿Cómo se calcula mi puntaje?", "How is my score calculated?"),
          a: tr(
            "Con volumen, frecuencia, estabilidad, reembolsos y contracargos de los últimos 90 días (en la demo, un historial simulado).",
            "From volume, frequency, stability, refunds and chargebacks over the last 90 days (in the demo, a simulated history).",
          ),
        },
        {
          q: tr("¿Cómo pago mi deuda?", "How do I repay my debt?"),
          a: tr(
            "Sola: cada venta verificada descuenta un porcentaje (la alícuota) de tu deuda y sube tu cupo.",
            "Automatically: each verified sale deducts a percentage (the alícuota) from your debt and raises your credit limit.",
          ),
        },
        {
          q: tr("¿Puedo ser tienda e inversor a la vez?", "Can I be a store and an investor at the same time?"),
          a: tr(
            "Sí, con la misma wallet. Son roles independientes y la comisión que pagas como tienda se reparte entre todos los inversores.",
            "Yes, with the same wallet. The roles are independent, and the fee you pay as a store is shared among all investors.",
          ),
        },
      ],
    },
    {
      title: tr("Integración", "Integration"),
      items: [
        {
          q: tr("¿Cómo se integra una empresa?", "How does a company integrate?"),
          a: tr(
            "Envía cada venta a nuestra API como un webhook firmado (HMAC con un secreto compartido). Nosotros verificamos la firma, descartamos los pagos repetidos y registramos la venta en Solana con un recibo único por pago. Si el medio de cobro tiene API, además consultamos el pago ahí antes de registrarlo.",
            "It sends each sale to our API as a signed webhook (HMAC with a shared secret). We verify the signature, drop repeated payments and record the sale on Solana with a unique receipt per payment. If the payment method has an API, we also look the payment up there before recording it.",
          ),
        },
        {
          q: tr("¿Qué medios ya están conectados?", "Which methods are already connected?"),
          a: tr(
            "En la demo, ninguno real: las ventas se simulan desde la página de tu tienda. El primer conector preparado es Mercado Pago (verifica la firma de su notificación y consulta el pago en su API); Izipay, Niubiz, Culqi y Shopify están en la hoja de ruta.",
            "In the demo, none for real: sales are simulated from your store page. The first connector built is Mercado Pago (it verifies its notification signature and looks the payment up in its API); Izipay, Niubiz, Culqi and Shopify are on the roadmap.",
          ),
        },
      ],
    },
    {
      title: tr("Seguridad", "Security"),
      items: [
        {
          q: tr("¿Cómo evitan ventas falsas?", "How do you prevent fake sales?"),
          a: tr(
            "Con tres capas: firma HMAC del webhook, un registro único por pago en la base de datos y un recibo por pago en Solana.",
            "With three layers: an HMAC signature on the webhook, a unique record per payment in the database, and a receipt per payment on Solana.",
          ),
        },
        {
          q: tr("¿Qué es simulado?", "What is simulated?"),
          a: tr(
            "Las ventas y su historial, la tasa SOL/US$ y el oráculo (centralizado). El programa, los movimientos de SOL y las reglas anti-fraude son reales.",
            "Sales and their history, the SOL/US$ rate and the (centralized) oracle. The program, SOL transfers and anti-fraud rules are real.",
          ),
        },
        {
          q: tr("Me sale “Blockhash not found” o “la transacción venció”", "I get “Blockhash not found” or “the transaction expired”"),
          a: tr(
            "La red de prueba tardó. Vuelve a intentarlo y aprueba en Phantom sin demorar.",
            "The test network was slow. Try again and approve in Phantom without delay.",
          ),
        },
      ],
    },
  ];
}

export default async function Page() {
  const { tr } = await getTr();
  const SECTIONS = sections(tr);
  return (
    <>
      <PageTitle
        title={tr("Preguntas frecuentes", "Frequently asked questions")}
        subtitle={tr("Todo lo que necesitas saber, en simple.", "Everything you need to know, in plain words.")}
      />

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label={tr("Secciones", "Sections")}>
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

      {tr(
        <p className="mt-8 text-sm text-slate-600">
          ¿Listo para probar?{" "}
          <Link className="font-medium text-teal-800 underline" href="/inversor">Invierte</Link> o{" "}
          <Link className="font-medium text-teal-800 underline" href="/tienda/crear">crea tu tienda</Link>.
        </p>,
        <p className="mt-8 text-sm text-slate-600">
          Ready to try it?{" "}
          <Link className="font-medium text-teal-800 underline" href="/inversor">Invest</Link> or{" "}
          <Link className="font-medium text-teal-800 underline" href="/tienda/crear">create your store</Link>.
        </p>,
      )}
    </>
  );
}
