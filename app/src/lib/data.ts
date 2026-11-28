import type { Connection } from "@solana/web3.js";
import { getProgram, requireChainConfig } from "./program";
import { getSupabase } from "./supabase";
import type { AdvanceData, AdvanceStatus } from "./types";

export type Decision = "approved" | "rejected" | "review" | "archived";

export type StoreRow = {
  id: string;
  name: string;
  merchant_pubkey: string;
  profile: "buena" | "normal" | "mala" | null;
  decision: Decision;
  risk_score: number | null;
  /** Cupo inicial en SOL (columna heredada del MVP en USDC). */
  credit_limit_usdc: number | null;
  retention_bps: number | null;
  metrics: {
    volume_30d_pen?: number;
    orders_30d?: number;
    approved_90d?: number;
    refunds_90d?: number;
    chargebacks_90d?: number;
    refund_rate?: number;
    chargeback_rate?: number;
    weekly_cv?: number;
  } | null;
  factors: Record<string, number> | null;
  is_mock: boolean;
  created_at: string;
  updated_at: string;
};

export type SaleRow = {
  id: number;
  store_id: string;
  occurred_at: string;
  amount_pen: number;
  kind: "approved" | "refund" | "chargeback";
  source: "history" | "live";
  mp_payment_id: string | null;
  tx_signature: string | null;
};

export const DECISION_LABEL: Record<Decision, { label: { es: string; en: string }; cls: string }> = {
  approved: { label: { es: "Aprobada", en: "Approved" }, cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  review: { label: { es: "En revisión", en: "Under review" }, cls: "bg-amber-50 text-amber-900 ring-amber-200" },
  rejected: { label: { es: "Rechazada", en: "Rejected" }, cls: "bg-red-50 text-red-800 ring-red-200" },
  archived: { label: { es: "Archivada", en: "Archived" }, cls: "bg-slate-50 text-slate-600 ring-slate-200" },
};

export const FACTOR_LABEL: Record<string, { es: string; en: string }> = {
  volumen: { es: "Volumen (30 días)", en: "Volume (30 days)" },
  frecuencia: { es: "Frecuencia de ventas", en: "Sales frequency" },
  estabilidad: { es: "Estabilidad semanal", en: "Weekly stability" },
  reembolsos: { es: "Reembolsos", en: "Refunds" },
  contracargos: { es: "Contracargos", en: "Chargebacks" },
};

export function db() {
  const s = getSupabase();
  if (!s) throw new Error("Supabase no está configurado (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
  return s;
}

export async function listStores(): Promise<StoreRow[]> {
  const { data, error } = await db()
    .from("stores")
    .select("*")
    .neq("decision", "archived")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as StoreRow[];
}

export async function recentSales(storeId: string, limit = 15): Promise<SaleRow[]> {
  const { data, error } = await db()
    .from("sales_history")
    .select("*")
    .eq("store_id", storeId)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as SaleRow[];
}

/** Invoca una Edge Function y devuelve su JSON (incluye el mensaje de error del servidor). */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke(name, { body });
  if (error) {
    // supabase-js envuelve las respuestas no-2xx; leemos el cuerpo para mostrar el motivo.
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  return data as T;
}

const n = (v: { toString(): string } | number) => (typeof v === "number" ? v : Number(v.toString()));

/* eslint-disable @typescript-eslint/no-explicit-any */
function statusOf(raw: any): AdvanceStatus {
  if (raw?.active) return "active";
  if (raw?.repaid) return "repaid";
  return "approved";
}

/** Todas las lineas del fondo, leidas de la cadena, indexadas por wallet de la tienda. */
export async function fetchAllAdvances(connection: Connection): Promise<Map<string, AdvanceData>> {
  const { pool } = requireChainConfig();
  const program = getProgram(connection);
  const all: any[] = await (program.account as any).advance.all([
    { memcmp: { offset: 8, bytes: pool.toBase58() } },
  ]);
  const out = new Map<string, AdvanceData>();
  for (const { publicKey, account: a } of all) {
    out.set(a.merchant.toBase58(), {
      address: publicKey.toBase58(),
      merchant: a.merchant.toBase58(),
      creditLimit: n(a.creditLimit),
      maxCreditLimit: n(a.maxCreditLimit),
      creditGrowthBps: n(a.creditGrowthBps),
      principal: n(a.principal),
      fee: n(a.fee),
      totalDue: n(a.totalDue),
      repaid: n(a.repaid),
      feeBps: n(a.feeBps),
      retentionBps: n(a.retentionBps),
      riskScore: n(a.riskScore),
      salesCount: n(a.salesCount),
      status: statusOf(a.status),
    });
  }
  return out;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
