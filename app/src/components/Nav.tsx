"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LangSwitch, useLang } from "@/i18n/client";
import { DEMO_MODE } from "@/lib/config";

// El boton de wallet solo existe en el navegador.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

const LINKS = [
  { href: "/inversor", label: { es: "Inversor", en: "Investor" } },
  { href: "/tienda", label: { es: "Tienda", en: "Store" } },
  { href: "/tienda/alta", label: { es: "Alta", en: "Sign up" } },
  { href: "/demo", label: { es: "Demo", en: "Demo" } },
  { href: "/transparencia", label: { es: "Transparencia", en: "Transparency" } },
  { href: "/faq", label: { es: "FAQ", en: "FAQ" } },
];

export default function Nav() {
  const path = usePathname();
  const { lang, tr } = useLang();
  return (
    <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
      {DEMO_MODE && (
        <div className="bg-amber-100 px-4 py-1 text-center text-xs text-amber-900">
          {tr(
            "Modo demo: datos simulados. Pagos, conversión a SOL y oráculo son de prueba.",
            "Demo mode: simulated data. Payments, SOL conversion and the oracle are for testing only.",
          )}
        </div>
      )}
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
          <Image src="/brand/alicuota-mark-64-v2.png" alt="" width={32} height={32} priority className="h-8 w-8" />
          Alícuota
        </Link>
        <div className="flex gap-1 text-sm">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-lg px-3 py-1.5 ${
                (l.href === "/tienda" ? path === "/tienda" : path.startsWith(l.href))
                  ? "bg-teal-50 font-medium text-teal-800"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {l.label[lang]}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <LangSwitch />
          <WalletMultiButton />
        </div>
      </nav>
    </header>
  );
}
