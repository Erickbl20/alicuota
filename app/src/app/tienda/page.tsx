import type { Metadata } from "next";
import { Suspense } from "react";
import StoreView from "./StoreView";

export const metadata: Metadata = { title: "Tienda · Alícuota" };

export default function Page() {
  // useSearchParams (tienda seleccionada) necesita un limite de Suspense.
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Cargando…</p>}>
      <StoreView />
    </Suspense>
  );
}
