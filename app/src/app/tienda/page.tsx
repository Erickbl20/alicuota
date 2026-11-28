import type { Metadata } from "next";
import { getTr } from "@/i18n/server";
import { Suspense } from "react";
import StoreView from "./StoreView";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return { title: tr("Tienda · Alícuota", "Store · Alícuota") };
}

export default async function Page() {
  const { tr } = await getTr();
  // useSearchParams (tienda seleccionada) necesita un limite de Suspense.
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">{tr("Cargando…", "Loading…")}</p>}>
      <StoreView />
    </Suspense>
  );
}
