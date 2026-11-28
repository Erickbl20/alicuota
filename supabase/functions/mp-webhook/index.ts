// Oraculo de Alicuota: recibe el webhook `payment` de Mercado Pago, lo verifica y lo registra.
//
// 1. Verifica la firma x-signature (HMAC-SHA256 del manifiesto id/request-id/ts).
// 2. Descarta duplicados (mp_payment_id UNIQUE en la tabla payments).
// 3. Obtiene el pago: API de Mercado Pago, o el pago simulado si MP_MOCK=true.
// 4. Venta aprobada -> record_sale en Solana (recibo por pago en la cadena), en SOL.
//    Reembolso / contracargo -> solo historial y puntaje, fuera de la cadena.
// 5. Guarda la venta en sales_history y recalcula el puntaje de la tienda.
//
// Secretos: MP_WEBHOOK_SECRET, ORACLE_SECRET_KEY, POOL_ADMIN, POOL_MINT (wSOL),
// opcionales: MP_ACCESS_TOKEN, MP_MOCK, SOLANA_RPC_URL.

import { adminClient, json, refreshScore } from "../_shared/http.ts";
import { LAMPORTS, penToLamports } from "../_shared/risk.ts";
import { PublicKey, env, recordSale } from "../_shared/solana.ts";

type Kind = "approved" | "refund" | "chargeback";
type VerifiedPayment = { amountPen: number; kind: Kind; storeId: string | null; collectorId: string | null };

const db = adminClient();

// ---------- Firma de Mercado Pago ----------

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** x-signature: "ts=...,v1=..."; manifiesto: "id:{data.id};request-id:{x-request-id};ts:{ts};" */
async function verifySignature(req: Request, dataId: string) {
  const header = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=").map((s) => s.trim()) as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  return safeEqual(await hmacHex(env("MP_WEBHOOK_SECRET"), manifest), parts.v1);
}

// ---------- Pago ----------

async function fetchPayment(dataId: string, body: Record<string, unknown>): Promise<VerifiedPayment> {
  if (Deno.env.get("MP_MOCK") === "true") {
    const mock = (body.mock ?? {}) as { amount?: number; store_id?: string; kind?: Kind };
    if (!mock.amount || mock.amount <= 0) throw new Error("Pago simulado sin monto");
    const kind: Kind = mock.kind === "refund" || mock.kind === "chargeback" ? mock.kind : "approved";
    return { amountPen: Number(mock.amount), kind, storeId: mock.store_id ?? null, collectorId: null };
  }
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
    headers: { Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}` },
  });
  if (!res.ok) throw new Error(`Mercado Pago respondio ${res.status}`);
  const p = await res.json();
  if (p.currency_id !== "PEN") throw new Error(`Moneda no soportada (${p.currency_id})`);
  const kind: Kind | null = p.status === "approved" ? "approved"
    : p.status === "refunded" ? "refund"
    : p.status === "charged_back" ? "chargeback"
    : null;
  if (!kind) throw new Error(`Estado de pago no procesable (${p.status})`);
  return {
    amountPen: Number(p.transaction_amount),
    kind,
    storeId: p.external_reference ?? null,
    collectorId: p.collector_id ? String(p.collector_id) : null,
  };
}

async function findStore(v: VerifiedPayment) {
  if (v.collectorId) {
    const { data } = await db.from("stores").select("*").eq("mp_user_id", v.collectorId).maybeSingle();
    if (data) return data;
  }
  if (v.storeId) {
    const { data } = await db.from("stores").select("*").eq("id", v.storeId).maybeSingle();
    if (data) return data;
  }
  throw new Error("Tienda no registrada en Alicuota");
}

/** Guarda un intento rechazado sin chocar con el UNIQUE del pago original. */
async function logRejected(dataId: string, status: "duplicate" | "invalid_signature", storeId = "desconocida") {
  await db.from("payments").insert({ mp_payment_id: `${dataId}-${status}-${Date.now()}`, store_id: storeId, status });
}

// ---------- Handler ----------

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Solo POST" });

  const url = new URL(req.url);
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    /* Mercado Pago tambien manda los datos por query string */
  }
  const type = (body.type as string) ?? url.searchParams.get("type");
  const dataId = String(url.searchParams.get("data.id") ?? (body.data as { id?: unknown })?.id ?? "");
  if (type !== "payment" || !/^[0-9]+$/.test(dataId)) return json(200, { ignored: true });

  const mockStore = ((body.mock ?? {}) as { store_id?: string }).store_id;

  // 1. Firma.
  if (!(await verifySignature(req, dataId))) {
    await logRejected(dataId, "invalid_signature", mockStore);
    return json(401, { error: "Firma invalida" });
  }

  // 2. Duplicados: reservamos el id primero.
  const { data: row, error: insertError } = await db
    .from("payments")
    .insert({ mp_payment_id: dataId, store_id: mockStore ?? "pendiente", status: "pending" })
    .select("id")
    .single();
  if (insertError) {
    if (insertError.code === "23505") {
      await logRejected(dataId, "duplicate", mockStore);
      return json(200, { duplicate: true }); // 200 para que Mercado Pago no reintente
    }
    return json(500, { error: insertError.message });
  }

  try {
    // 3. Pago verificado + tienda.
    const payment = await fetchPayment(dataId, body);
    const store = await findStore(payment);
    let signature: string | null = null;
    let retainedUsdc = 0;

    // 4. Solo las ventas aprobadas van a la cadena.
    if (payment.kind === "approved") {
      if (store.decision !== "approved" && store.decision !== "review") throw new Error("La tienda no tiene una linea activa");
      // Soles -> SOL con la tasa simbolica; el oraculo envuelve lo que haga falta para la alicuota.
      const saleUnits = penToLamports(payment.amountPen);
      const maxRetained = (saleUnits * BigInt(store.retention_bps ?? 1_000) + 9_999n) / 10_000n;
      const r = await recordSale(new PublicKey(store.merchant_pubkey), BigInt(dataId), saleUnits, maxRetained);
      signature = r.signature;
      retainedUsdc = Number(r.retained) / LAMPORTS; // columna retained_usdc: monto en el token del fondo (SOL)
    }

    // 5. Historial + puntaje.
    await db.from("sales_history").insert({
      store_id: store.id,
      amount_pen: payment.amountPen,
      kind: payment.kind,
      source: "live",
      mp_payment_id: dataId,
      tx_signature: signature,
    });
    await db
      .from("payments")
      .update({
        store_id: store.id,
        amount_pen: payment.amountPen,
        retained_usdc: retainedUsdc,
        tx_signature: signature,
        status: payment.kind === "approved" ? "verified" : payment.kind,
      })
      .eq("id", row.id);
    const s = await refreshScore(db, store.id);

    return json(200, { ok: true, kind: payment.kind, signature, retained_usdc: retainedUsdc, score: s.score });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("mp-webhook:", message);
    // Liberamos el id para que un reintento de Mercado Pago pueda procesarse.
    await db
      .from("payments")
      .update({ status: "failed", error: message.slice(0, 500), mp_payment_id: `${dataId}-failed-${Date.now()}` })
      .eq("id", row.id);
    return json(500, { error: message });
  }
});
