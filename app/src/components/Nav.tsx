"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DEMO_MODE } from "@/lib/config";

// El boton de wallet solo existe en el navegador.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

const LINKS = [
  { href: "/inversor", label: "Inversor" },
  { href: "/tienda", label: "Tienda" },
  { href: "/tienda/alta", label: "Alta" },
  { href: "/demo", label: "Demo" },
  { href: "/faq", label: "FAQ" },
];

export default function Nav() {
  const path = usePathname();
  return (
    <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
      {DEMO_MODE && (
        <div className="bg-amber-100 px-4 py-1 text-center text-xs text-amber-900">
          Modo demo: datos simulados. Pagos, conversión a SOL y oráculo son de prueba.
        </div>
      )}
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="text-lg font-semibold tracking-tight text-slate-900">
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
              {l.label}
            </Link>
          ))}
        </div>
        <div className="ml-auto">
          <WalletMultiButton />
        </div>
      </nav>
    </header>
  );
}
