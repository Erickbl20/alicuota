import type { Metadata } from "next";
import { getTr } from "@/i18n/server";
import OnboardView from "./OnboardView";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return { title: tr("Alta de tienda · Alícuota", "Store sign-up · Alícuota") };
}

export default function Page() {
  return <OnboardView />;
}
