import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import InvestorStores from "../inversor/InvestorStores";

export const metadata: Metadata = { title: "Demo · Alícuota" };

/** Solo lectura, para el pitch: las 3 tiendas mockup (buena, normal, mala) y sus lineas en Solana. */
export default function Page() {
  return (
    <>
      <PageTitle
        title="Demo: tiendas de ejemplo"
        subtitle="Tres tiendas mockup con 90 días de ventas simuladas: una buena, una normal y una mala. Solo lectura."
      />
      <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-emerald-700">Buena (80–100)</b>: mucho volumen, estable, pocos reembolsos → cupo alto (3 SOL).
        </p>
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-amber-700">Normal (50–79)</b>: volumen medio, algo irregular → cupo inicial (1 SOL).
        </p>
        <p className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <b className="text-red-700">Mala (menos de 50)</b>: poco volumen, volátil, muchos contracargos → rechazada.
        </p>
      </div>
      <InvestorStores mockOnly />
      <p className="mt-6 text-sm text-slate-600">
        ¿Quieres probar con tu propia tienda? <Link className="font-medium text-teal-800 underline" href="/tienda/alta">Dala de alta</Link> con tu wallet de Phantom en devnet.
      </p>
    </>
  );
}
