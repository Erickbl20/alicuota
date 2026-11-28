import type { Metadata } from "next";
import { getTr } from "@/i18n/server";
import InvestorView from "./InvestorView";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return { title: tr("Inversor · Alícuota", "Investor · Alícuota") };
}

export default function Page() {
  return <InvestorView />;
}
