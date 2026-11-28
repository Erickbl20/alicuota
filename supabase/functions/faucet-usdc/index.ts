// Faucet de USDC de prueba (devnet) para que cualquiera pueda probar como inversor.
// Reparte desde la reserva de USDC del admin del servidor (no tiene la autoridad del mint).
// Limites: una vez por wallet cada 24 h y un tope global de entregas.
// Si la wallet casi no tiene SOL, tambien envia 0,02 SOL para comisiones.
//
// Body: { wallet: string }

import {
  Keypair,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "npm:@solana/web3.js@1.99.0";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
} from "npm:@solana/spl-token@0.4.15";
import { adminClient, cors, json } from "../_shared/http.ts";
import { PublicKey, ata, connection, keypairFromSecret, poolAccounts } from "../_shared/solana.ts";

const AMOUNT_USDC = 500;
const SOL_TOPUP = 0.02;
const MAX_CLAIMS = 300;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Solo POST" });

  let wallet: PublicKey;
  try {
    const body = await req.json();
    wallet = new PublicKey(body.wallet ?? "");
  } catch {
    return json(400, { error: "Wallet invalida" });
  }

  const db = adminClient();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: recent } = await db
    .from("faucet_claims")
    .select("created_at")
    .eq("wallet", wallet.toBase58())
    .gte("created_at", since)
    .limit(1);
  if (recent?.length) return json(429, { error: "Ya pediste USDC de prueba en las ultimas 24 horas" });
  const { count } = await db.from("faucet_claims").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_CLAIMS) return json(429, { error: "El faucet de la demo se agoto" });

  try {
    const conn = connection();
    const admin: Keypair = keypairFromSecret("SERVER_ADMIN_SECRET_KEY");
    const { mint } = poolAccounts();
    const from = ata(admin.publicKey, mint);
    const to = ata(wallet, mint);

    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, to, wallet, mint),
      createTransferCheckedInstruction(from, mint, to, admin.publicKey, BigInt(AMOUNT_USDC * 1_000_000), 6),
    );
    const sol = await conn.getBalance(wallet);
    const solSent = sol < 0.01 * LAMPORTS_PER_SOL ? SOL_TOPUP : 0;
    if (solSent) {
      tx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: wallet, lamports: solSent * LAMPORTS_PER_SOL }));
    }
    const signature = await sendAndConfirmTransaction(conn, tx, [admin], { commitment: "confirmed" });

    await db.from("faucet_claims").insert({
      wallet: wallet.toBase58(),
      amount_usdc: AMOUNT_USDC,
      sol_sent: solSent,
      tx_signature: signature,
    });
    return json(200, { amount_usdc: AMOUNT_USDC, sol_sent: solSent, signature });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("faucet-usdc:", message);
    return json(500, { error: `No se pudo enviar: ${message.slice(0, 200)}` });
  }
});
