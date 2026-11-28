// Oraculo de Alicuota: recibe el webhook `payment` de Mercado Pago, lo verifica
// y registra el pago en Solana (instruccion record_sale).
//
// 1. Verifica la firma x-signature (HMAC-SHA256 del manifiesto id/request-id/ts).
// 2. Descarta duplicados (mp_payment_id UNIQUE en la tabla payments).
// 3. Consulta el pago en la API de Mercado Pago (o usa el pago simulado si MP_MOCK=true).
// 4. Convierte soles -> USDC y llama a record_sale firmando con la llave del oraculo.
//
// Secretos (supabase secrets set): MP_WEBHOOK_SECRET, ORACLE_SECRET_KEY, POOL_ADMIN, USDC_MINT,
// opcionales: MP_ACCESS_TOKEN, MP_MOCK, SOLANA_RPC_URL, FX_PEN_USD.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase.

import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "npm:@solana/web3.js@1.99.0";

const PROGRAM_ID = new PublicKey("3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou");
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
// Del IDL: discriminador de la instruccion record_sale.
const RECORD_SALE_DISC = new Uint8Array([224, 117, 233, 68, 233, 154, 0, 29]);
// SaleReceipt: 8 disc + advance(32) + payment_id(8) + sale_amount(8) -> retained en el offset 56.
const RECEIPT_RETAINED_OFFSET = 56;

const env = (k: string, required = true) => {
  const v = Deno.env.get(k);
  if (required && !v) throw new Error(`Falta el secreto ${k}`);
  return v ?? "";
};

const supabase = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// ---------- Firma de Mercado Pago ----------

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** x-signature: "ts=1704908010,v1=618c8534..."; manifiesto: "id:{data.id};request-id:{x-request-id};ts:{ts};" */
async function verifySignature(req: Request, dataId: string) {
  const header = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=").map((s) => s.trim()) as [string, string]),
  );
  if (!parts.ts || !parts.v1) return false;
  // Mercado Pago indica usar el id en minusculas si es alfanumerico.
  const id = /^[0-9]+$/.test(dataId) ? dataId : dataId.toLowerCase();
  const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
  const expected = await hmacHex(env("MP_WEBHOOK_SECRET"), manifest);
  return safeEqual(expected, parts.v1);
}

// ---------- Pago ----------

type VerifiedPayment = { amountPen: number; storeId: string | null; collectorId: string | null };

async function fetchPayment(dataId: string, body: Record<string, unknown>): Promise<VerifiedPayment> {
  if (Deno.env.get("MP_MOCK") === "true") {
    // Modo prueba: el pago simulado viaja en el cuerpo firmado (ver enviar_webhook.py).
    const mock = (body.mock ?? {}) as { amount?: number; store_id?: string };
    if (!mock.amount || mock.amount <= 0) throw new Error("Pago simulado sin monto");
    return { amountPen: Number(mock.amount), storeId: mock.store_id ?? null, collectorId: null };
  }
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
    headers: { Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}` },
  });
  if (!res.ok) throw new Error(`Mercado Pago respondio ${res.status}`);
  const p = await res.json();
  if (p.status !== "approved") throw new Error(`Pago no aprobado (${p.status})`);
  if (p.currency_id !== "PEN") throw new Error(`Moneda no soportada (${p.currency_id})`);
  return {
    amountPen: Number(p.transaction_amount),
    storeId: p.external_reference ?? null,
    collectorId: p.collector_id ? String(p.collector_id) : null,
  };
}

async function findStore(v: VerifiedPayment) {
  if (v.collectorId) {
    const { data } = await supabase.from("stores").select("*").eq("mp_user_id", v.collectorId).maybeSingle();
    if (data) return data;
  }
  if (v.storeId) {
    const { data } = await supabase.from("stores").select("*").eq("id", v.storeId).maybeSingle();
    if (data) return data;
  }
  throw new Error("Tienda no registrada en Alicuota");
}

// ---------- Solana ----------

const pda = (...seeds: Uint8Array[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const enc = (s: string) => new TextEncoder().encode(s);

function u64le(n: bigint) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}

async function recordSale(merchant: PublicKey, paymentId: bigint, saleUnits: bigint) {
  const connection = new Connection(Deno.env.get("SOLANA_RPC_URL") || "https://api.devnet.solana.com", "confirmed");
  const oracle = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env("ORACLE_SECRET_KEY"))));
  const admin = new PublicKey(env("POOL_ADMIN"));
  const mint = new PublicKey(env("USDC_MINT"));

  const pool = pda(enc("pool"), admin.toBytes());
  const vault = pda(enc("vault"), pool.toBytes());
  const advance = pda(enc("advance"), pool.toBytes(), merchant.toBytes());
  const receipt = pda(enc("sale"), advance.toBytes(), u64le(paymentId));
  const operatorAta = PublicKey.findProgramAddressSync(
    [oracle.publicKey.toBytes(), TOKEN_PROGRAM_ID.toBytes(), mint.toBytes()],
    ATA_PROGRAM_ID,
  )[0];

  const data = new Uint8Array(24);
  data.set(RECORD_SALE_DISC, 0);
  data.set(u64le(paymentId), 8);
  data.set(u64le(saleUnits), 16);

  // Orden de cuentas segun el IDL.
  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: oracle.publicKey, isSigner: true, isWritable: true },
      { pubkey: pool, isSigner: false, isWritable: true },
      { pubkey: advance, isSigner: false, isWritable: true },
      { pubkey: receipt, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: operatorAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    // deno-lint-ignore no-explicit-any
    data: data as any,
  });

  const signature = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [oracle], {
    commitment: "confirmed",
  });
  const acc = await connection.getAccountInfo(receipt, "confirmed");
  const retained = acc ? new DataView(acc.data.buffer, acc.data.byteOffset).getBigUint64(RECEIPT_RETAINED_OFFSET, true) : 0n;
  return { signature, retained };
}

// ---------- Handler ----------

/** Guarda un intento rechazado sin chocar con el UNIQUE del pago original. */
async function logRejected(dataId: string, status: "duplicate" | "invalid_signature", storeId = "desconocida") {
  await supabase.from("payments").insert({
    mp_payment_id: `${dataId}-${status}-${Date.now()}`,
    store_id: storeId,
    status,
  });
}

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
  if (type !== "payment" || !/^[0-9]+$/.test(dataId)) {
    return json(200, { ignored: true });
  }

  // 1. Firma.
  if (!(await verifySignature(req, dataId))) {
    await logRejected(dataId, "invalid_signature");
    return json(401, { error: "Firma invalida" });
  }

  // 2. Duplicados: reservamos el id primero. Si ya existe, es un reintento o un ataque de repeticion.
  const { data: row, error: insertError } = await supabase
    .from("payments")
    .insert({ mp_payment_id: dataId, store_id: "pendiente", status: "pending" })
    .select("id")
    .single();
  if (insertError) {
    if (insertError.code === "23505") {
      await logRejected(dataId, "duplicate");
      // 200 para que Mercado Pago no siga reintentando.
      return json(200, { duplicate: true });
    }
    return json(500, { error: insertError.message });
  }

  try {
    // 3. Pago verificado + tienda.
    const payment = await fetchPayment(dataId, body);
    const store = await findStore(payment);
    const fx = Number(Deno.env.get("FX_PEN_USD") || "3.75");
    const saleUnits = BigInt(Math.ceil((payment.amountPen / fx) * 1_000_000));

    // 4. Registro en Solana.
    const { signature, retained } = await recordSale(new PublicKey(store.merchant_pubkey), BigInt(dataId), saleUnits);

    await supabase
      .from("payments")
      .update({
        store_id: store.id,
        amount_pen: payment.amountPen,
        retained_usdc: Number(retained) / 1_000_000,
        tx_signature: signature,
        status: "verified",
      })
      .eq("id", row.id);

    return json(200, { ok: true, signature });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("mp-webhook:", message);
    await supabase.from("payments").update({ status: "failed", error: message.slice(0, 500) }).eq("id", row.id);
    // 500 para que Mercado Pago reintente; el reintento chocara con el UNIQUE, asi que liberamos el id.
    await supabase.from("payments").update({ mp_payment_id: `${dataId}-failed-${Date.now()}` }).eq("id", row.id);
    return json(500, { error: message });
  }
});
