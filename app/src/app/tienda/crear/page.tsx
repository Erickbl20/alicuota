import type { Metadata } from "next";
import { getTr } from "@/i18n/server";
import OnboardView from "./OnboardView";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return { title: tr("Crear tienda · Alícuota", "Create store · Alícuota") };
}

export default function Page() {
  return <OnboardView />;
}
