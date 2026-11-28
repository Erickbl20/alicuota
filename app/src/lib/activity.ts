import { callFunction, db } from "./data";

export type ActivityKind = "deposit" | "withdraw" | "draw";

export type ActivityRow = {
  id: number;
  wallet: string;
  kind: ActivityKind;
  amount_lamports: number;
  shares: number | null;
  fee_lamports: number | null;
  tx_signature: string;
  occurred_at: string;
};

export const ACTIVITY_LABEL: Record<ActivityKind, { label: string; labelEn: string; cls: string }> = {
  deposit: { label: "Inversión", labelEn: "Investment", cls: "text-teal-800" },
  withdraw: { label: "Retiro de inversión", labelEn: "Investment withdrawal", cls: "text-emerald-700" },
  draw: { label: "Retiro de tienda", labelEn: "Store draw", cls: "text-indigo-700" },
};

export async function fetchActivity(wallet: string, kinds?: ActivityKind[]): Promise<ActivityRow[]> {
  let q = db().from("activity").select("*").eq("wallet", wallet).order("occurred_at", { ascending: false }).limit(50);
  if (kinds) q = q.in("kind", kinds);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityRow[];
}

/** Envia solo la firma: el servidor verifica la transaccion en devnet y la guarda. */
export function recordActivity(signature: string) {
  return callFunction("record-activity", { signature }).catch(() => null);
}

/** Recupera movimientos previos de la wallet (ultimas transacciones) que aun no esten en el historial. */
export function syncActivity(wallet: string) {
  return callFunction("record-activity", { wallet }).catch(() => null);
}

/** Totales para el resumen del inversor (lamports). */
export function investorTotals(rows: ActivityRow[]) {
  let deposited = 0;
  let withdrawn = 0;
  for (const r of rows) {
    if (r.kind === "deposit") deposited += Number(r.amount_lamports);
    if (r.kind === "withdraw") withdrawn += Number(r.amount_lamports);
  }
  return { deposited, withdrawn };
}
