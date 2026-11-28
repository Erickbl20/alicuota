import type { Metadata } from "next";
import StoreView from "./StoreView";

export const metadata: Metadata = { title: "Tienda · Alícuota" };

export default function Page() {
  return <StoreView />;
}
