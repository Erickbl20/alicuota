import type { Metadata } from "next";
import { getTr } from "@/i18n/server";
import TransparencyView from "./TransparencyView";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await getTr();
  return {
    title: tr("Transparencia · Alícuota", "Transparency · Alícuota"),
    description: tr(
      "Los números del fondo, leídos en vivo de Solana y comprobados al lamport.",
      "The fund's numbers, read live from Solana and checked to the lamport.",
    ),
  };
}

export default function Page() {
  return <TransparencyView />;
}
