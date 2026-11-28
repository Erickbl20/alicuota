import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { env } from "./solana.ts";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

export function adminClient() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
}

// deno-lint-ignore no-explicit-any
type Db = any;

/** Recalcula el puntaje de una tienda desde su historial y lo guarda. */
export async function refreshScore(db: Db, storeId: string) {
  const { score } = await import("./risk.ts");
  const { data: metrics, error } = await db.rpc("store_metrics", { p_store: storeId });
  if (error) throw new Error(error.message);
  const s = score(metrics);
  const { data: store } = await db.from("stores").select("decision").eq("id", storeId).single();
  // Una tienda aprobada que cae bajo 50 queda "en revision" (fuera de la cadena) y vuelve si mejora.
  let decision = store?.decision;
  if (decision === "approved" && s.score < 50) decision = "review";
  else if (decision === "review" && s.score >= 50) decision = "approved";
  await db
    .from("stores")
    .update({ risk_score: s.score, metrics: { ...metrics, ...s.rates }, factors: s.factors, decision, updated_at: new Date().toISOString() })
    .eq("id", storeId);
  return { ...s, metrics, decision };
}
