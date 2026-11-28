import type { Metadata } from "next";
import PaymentsView from "./PaymentsView";

export const metadata: Metadata = { title: "Pagos · Alícuota" };

export default function Page() {
  return <PaymentsView />;
}
