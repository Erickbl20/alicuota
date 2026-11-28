import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Nav from "@/components/Nav";
import Providers from "@/components/Providers";
import { getTr } from "@/i18n/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// El idioma depende de la peticion (cookie / Accept-Language): las rutas se renderizan por peticion.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return {
    title: "Alícuota",
    description: tr(
      "Línea de crédito para tiendas que cobran con Mercado Pago. Crece con cada pago verificado y se paga sola con un porcentaje de cada venta.",
      "A credit line for stores that get paid through Mercado Pago. It grows with every verified payment and repays itself with a percentage of each sale.",
    ),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Idioma: cookie elegida por el usuario o, si no hay, el del navegador (Accept-Language).
  const { lang } = await getTr();
  return (
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Providers lang={lang}>
          <Nav />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
          <footer className="border-t border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
            Alícuota · Solana devnet · Hackathon Dev3pack
          </footer>
        </Providers>
      </body>
    </html>
  );
}
