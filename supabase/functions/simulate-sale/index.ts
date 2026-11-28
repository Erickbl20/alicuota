// Ventas dummy desde la pagina de la tienda.
// El navegador nunca ve el secreto de firma: esta funcion arma el webhook `payment` como lo haria
// Mercado Pago, lo firma con HMAC (MP_WEBHOOK_SECRET) y lo envia a mp-webhook, el mismo camino
// verificado que usan los pagos reales (firma + UNIQUE + recibo en la cadena).
//
// Body: { store_id, amount_pen, kind: "approved" | "refund" | "chargeback",
//         attack?: "duplicate" | "bad_signature" }   // para mostrar las protecciones en la demo

import { adminClient, cors, json } from "../_shared/http.ts";
import { env } from "../_shared/solana.ts";

const KINDS = ["approved", "refund", "chargeback"] as const;

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendWebhook(paymentId: string, body: unknown, badSignature = false) {
  const requestId = crypto.randomUUID();
  const ts = String(Date.now());
  const v1 = badSignature
    ? "0".repeat(64)
    : await hmacHex(env("MP_WEBHOOK_SECRET"), `id:${paymentId};request-id:${requestId};ts:${ts};`);
  const res = await fetch(`${env("SUPABASE_URL")}/functions/v1/mp-webhook?data.id=${paymentId}&type=payment`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Solo POST" });

  let input: { store_id?: string; amount_pen?: number; kind?: string; attack?: string };
  try {
    input = await req.json();
  } catch {
    return json(400, { error: "JSON invalido" });
  }

  const amount = Math.round(Number(input.amount_pen) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 2_000) {
    return json(400, { error: "Monto entre S/ 0.01 y S/ 2 000" });
  }
  const kind = KINDS.includes(input.kind as (typeof KINDS)[number]) ? input.kind : "approved";

  const db = adminClient();
  const { data: store } = await db.from("stores").select("id, decision").eq("id", input.store_id ?? "").maybeSingle();
  if (!store) return json(404, { error: "Tienda no encontrada" });
  if (store.decision === "rejected" || store.decision === "archived") {
    return json(400, { error: "La tienda no tiene una linea activa" });
  }

  // ID numerico como los de Mercado Pago.
  const paymentId = String(1_500_000_000 + Math.floor(Math.random() * 8_000_000_000));
  const webhookBody = {
    action: "payment.created",
    api_version: "v1",
    type: "payment",
    live_mode: false,
    data: { id: paymentId },
    mock: { amount, store_id: store.id, kind },
  };

  if (input.attack === "bad_signature") {
    return json(200, { payment_id: paymentId, results: [await sendWebhook(paymentId, webhookBody, true)] });
  }
  const results = [await sendWebhook(paymentId, webhookBody)];
  if (input.attack === "duplicate") results.push(await sendWebhook(paymentId, webhookBody));
  return json(200, { payment_id: paymentId, results });
});
