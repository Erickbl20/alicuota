import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { getTr } from "@/i18n/server";
import InvestorStores from "../inversor/InvestorStores";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return { title: tr("Demo · Alícuota", "Demo · Alícuota") };
}

/** Solo lectura, para el pitch: las 3 tiendas mockup (buena, normal, mala) y sus lineas en Solana. */
export default async function Page() {
  const { tr } = await getTr();
  return (
    <>
      <PageTitle
        title={tr("Demo: tiendas de ejemplo", "Demo: sample stores")}
        subtitle={tr(
          "Tres tiendas mockup con 90 días de ventas simuladas: una buena, una normal y una mala. Solo lectura.",
          "Three mockup stores with 90 days of simulated sales: a good one, an average one and a bad one. Read-only.",
        )}
      />
      <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-emerald-700">{tr("Buena (80–100)", "Good (80–100)")}</b>
          {tr(
            ": mucho volumen, estable, pocos reembolsos → cupo alto (3 SOL).",
            ": high volume, stable, few refunds → high credit limit (3 SOL).",
          )}
        </p>
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-amber-700">{tr("Normal (50–79)", "Average (50–79)")}</b>
          {tr(
            ": volumen medio, algo irregular → cupo inicial (1 SOL).",
            ": medium volume, somewhat irregular → starting credit limit (1 SOL).",
          )}
        </p>
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-red-700">{tr("Mala (menos de 50)", "Bad (below 50)")}</b>
          {tr(
            ": poco volumen, volátil, muchos contracargos → rechazada.",
            ": low volume, volatile, many chargebacks → rejected.",
          )}
        </p>
      </div>
      <InvestorStores mockOnly />
      <p className="mt-6 text-sm text-slate-600">
        {tr("¿Quieres probar con tu propia tienda? ", "Want to try it with your own store? ")}
        <Link className="font-medium text-teal-800 underline" href="/tienda/crear">
          {tr("Crea tu tienda", "Create your store")}
        </Link>
        {tr(" con tu wallet de Phantom en devnet.", " with your Phantom wallet on devnet.")}
      </p>
    </>
  );
}
