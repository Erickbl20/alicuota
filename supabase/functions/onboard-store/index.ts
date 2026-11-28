// Alta de tienda (MVP, datos simulados):
// 1. Genera ~90 dias de ventas segun el perfil (buena / normal / mala / azar) y las guarda.
// 2. Calcula el puntaje de riesgo (volumen, frecuencia, estabilidad, reembolsos, contracargos).
// 3. Si aprueba, abre la linea en la cadena (approve_advance, firma el admin del servidor)
//    y envia 0,01 SOL de devnet a la tienda real para comisiones. Si sale "mala", la rechaza.
// Montos de la linea en SOL (fondo en wSOL, tasa simbolica 1 SOL = 500 USD).
//
// Body: { name: string, wallet: string, profile: "buena" | "normal" | "mala" | "azar", mock?: boolean }

import { adminClient, cors, json, refreshScore } from "../_shared/http.ts";
import { decide, generateHistory, type Profile } from "../_shared/risk.ts";
import { PublicKey, approveLine } from "../_shared/solana.ts";

const MAX_STORES = 60; // tope para no vaciar el SOL del servidor en la demo
const U = 1_000_000_000; // lamports por SOL
const SOL_GIFT_REAL_STORE = 0.01; // para comisiones; las tiendas mockup no reciben

function slug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "tienda";
  return `${base}-${crypto.randomUUID().slice(0, 4)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Solo POST" });

  let body: { name?: string; wallet?: string; profile?: string; mock?: boolean };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "JSON invalido" });
  }

  const name = (body.name ?? "").trim().slice(0, 60);
  if (name.length < 2) return json(400, { error: "Escribe el nombre de la tienda" });
  let merchant: PublicKey;
  try {
    merchant = new PublicKey(body.wallet ?? "");
  } catch {
    return json(400, { error: "Wallet invalida" });
  }
  const options: Profile[] = ["buena", "normal", "mala"];
  const profile: Profile = options.includes(body.profile as Profile)
    ? (body.profile as Profile)
    : options[Math.floor(Math.random() * 3)];

  const db = adminClient();

  const { count } = await db.from("stores").select("id", { count: "exact", head: true }).neq("decision", "archived");
  if ((count ?? 0) >= MAX_STORES) return json(429, { error: "Se alcanzo el limite de tiendas de la demo" });

  const { data: existing } = await db
    .from("stores")
    .select("id")
    .eq("merchant_pubkey", merchant.toBase58())
    .neq("decision", "archived")
    .maybeSingle();
  if (existing) return json(409, { error: "Esta wallet ya tiene una tienda registrada", store_id: existing.id });

  // 1. Tienda + historial simulado.
  const id = slug(name);
  const { error: insErr } = await db.from("stores").insert({
    id,
    name,
    merchant_pubkey: merchant.toBase58(),
    profile,
    decision: "review",
    is_mock: Boolean(body.mock),
  });
  if (insErr) return json(500, { error: insErr.message });

  const history = generateHistory(id, profile);
  for (let i = 0; i < history.length; i += 500) {
    const { error } = await db.from("sales_history").insert(history.slice(i, i + 500));
    if (error) {
      await db.from("stores").delete().eq("id", id);
      return json(500, { error: error.message });
    }
  }

  // 2. Puntaje.
  const s = await refreshScore(db, id);
  const terms = decide(s.score, Number(s.metrics.volume_30d_pen));

  if (terms.decision === "rejected") {
    await db.from("stores").update({ decision: "rejected" }).eq("id", id);
    return json(200, { store_id: id, profile, score: s.score, factors: s.factors, decision: "rejected" });
  }

  // 3. Linea en la cadena + SOL para comisiones.
  try {
    const { signature, advance } = await approveLine(merchant, {
      creditLimit: BigInt(Math.round(terms.creditLimit * U)),
      maxCreditLimit: BigInt(Math.round(terms.maxCreditLimit * U)),
      growthBps: 1_000,
      feeBps: 500,
      retentionBps: terms.retentionBps,
      riskScore: Math.round(s.score * 10),
    }, body.mock ? 0 : SOL_GIFT_REAL_STORE);
    await db
      .from("stores")
      .update({ decision: "approved", credit_limit_usdc: terms.creditLimit, retention_bps: terms.retentionBps })
      .eq("id", id);
    return json(200, {
      store_id: id,
      profile,
      score: s.score,
      factors: s.factors,
      decision: "approved",
      credit_limit_sol: terms.creditLimit,
      max_credit_limit_sol: terms.maxCreditLimit,
      retention_bps: terms.retentionBps,
      advance,
      signature,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("onboard-store:", message);
    await db.from("stores").delete().eq("id", id); // borra tambien su historial (cascade)
    return json(500, { error: `No se pudo abrir la linea: ${message}` });
  }
});
