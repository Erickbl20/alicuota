import type { Metadata } from "next";
import OnboardView from "./OnboardView";

export const metadata: Metadata = { title: "Alta de tienda · Alícuota" };

export default function Page() {
  return <OnboardView />;
}
