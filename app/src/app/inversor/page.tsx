import type { Metadata } from "next";
import InvestorView from "./InvestorView";

export const metadata: Metadata = { title: "Inversor · Alícuota" };

export default function Page() {
  return <InvestorView />;
}
