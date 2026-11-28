// Registra movimientos verificados en la cadena para el historial "Mi actividad".
//
// Body: { signature: string }  -> verifica y guarda esa transaccion.
//       { wallet: string }     -> sincroniza las ultimas transacciones de la wallet (recupera historial previo).
//
// Verificacion: la transaccion existe en devnet, no fallo, y nuestro programa emitio (en su propio
// contexto de ejecucion) un evento InvestorDeposited / InvestorWithdrew del fondo actual, o un
// AdvanceDrawn cuya linea pertenece al fondo actual. El navegador solo envia la firma.

import { adminClient, cors, json } from "../_shared/http.ts";
import { PROGRAM_ID, PublicKey, advancePda, connection, poolAccounts } from "../_shared/solana.ts";

const DISC = {
  InvestorDeposited: [167, 232, 74, 118, 168, 48, 249, 170],
  InvestorWithdrew: [253, 253, 70, 118, 149, 54, 114, 18],
  AdvanceDrawn: [207, 95, 88, 64, 17, 127, 211, 208],
};

type Row = {
  wallet: string;
  kind: "deposit" | "withdraw" | "draw";
  amount_lamports: number;
  shares: number | null;
  fee_lamports: number | null;
  pool: string;
  tx_signature: string;
  occurred_at: string;
};

const sameDisc = (b: Uint8Array, d: number[]) => d.every((x, i) => b[i] === x);
const key = (b: Uint8Array, o: number) => new PublicKey(b.slice(o, o + 32)).toBase58();
const u64 = (b: Uint8Array, o: number) => Number(new DataView(b.buffer, b.byteOffset).getBigUint64(o, true));

/** "Program data:" emitidos por NUESTRO programa (no por otros programas de la transaccion). */
function ourEvents(logs: string[]): Uint8Array[] {
  const stack: string[] = [];
  const out: Uint8Array[] = [];
  const ours = PROGRAM_ID.toBase58();
  for (const line of logs) {
    const inv = line.match(/^Program (\w+) invoke \[\d+\]$/);
    if (inv) {
      stack.push(inv[1]);
      continue;
    }
    if (/^Program \w+ (success|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    const data = line.match(/^Program data: (.+)$/);
    if (data && stack[stack.length - 1] === ours) {
      out.push(Uint8Array.from(atob(data[1]), (c) => c.charCodeAt(0)));
    }
  }
  return out;
}

async function parseTx(signature: string): Promise<Row | null> {
  const conn = connection();
  const tx = await conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx || tx.meta?.err || !tx.meta?.logMessages) return null;
  const { pool } = poolAccounts();
  const occurred_at = new Date((tx.blockTime ?? Date.now() / 1000) * 1000).toISOString();

  for (const ev of ourEvents(tx.meta.logMessages)) {
    if (sameDisc(ev, DISC.InvestorDeposited) || sameDisc(ev, DISC.InvestorWithdrew)) {
      const deposit = sameDisc(ev, DISC.InvestorDeposited);
      if (key(ev, 8) !== pool.toBase58()) continue; // otro fondo
      // deposit: amount, shares · withdraw: shares, amount
      const a = u64(ev, 72), b = u64(ev, 80);
      return {
        wallet: key(ev, 40),
        kind: deposit ? "deposit" : "withdraw",
        amount_lamports: deposit ? a : b,
        shares: deposit ? b : a,
        fee_lamports: null,
        pool: pool.toBase58(),
        tx_signature: signature,
        occurred_at,
      };
    }
    if (sameDisc(ev, DISC.AdvanceDrawn)) {
      const merchant = new PublicKey(ev.slice(40, 72));
      // La linea del evento debe ser la de esa tienda en el fondo actual.
      if (key(ev, 8) !== advancePda(pool, merchant).toBase58()) continue;
      return {
        wallet: merchant.toBase58(),
        kind: "draw",
        amount_lamports: u64(ev, 72),
        shares: null,
        fee_lamports: u64(ev, 80),
        pool: pool.toBase58(),
        tx_signature: signature,
        occurred_at,
      };
    }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Solo POST" });

  let body: { signature?: string; wallet?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "JSON invalido" });
  }
  const db = adminClient();

  try {
    let signatures: string[] = [];
    if (body.signature) {
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(body.signature)) return json(400, { error: "Firma invalida" });
      signatures = [body.signature];
    } else if (body.wallet) {
      const wallet = new PublicKey(body.wallet);
      const recent = await connection().getSignaturesForAddress(wallet, { limit: 25 }, "confirmed");
      const candidates = recent.filter((s) => !s.err).map((s) => s.signature);
      const { data: known } = await db.from("activity").select("tx_signature").in("tx_signature", candidates);
      const seen = new Set((known ?? []).map((k: { tx_signature: string }) => k.tx_signature));
      signatures = candidates.filter((s) => !seen.has(s));
    } else {
      return json(400, { error: "Envia signature o wallet" });
    }

    const saved: Row[] = [];
    for (const sig of signatures) {
      // Recien confirmada puede tardar unos segundos en estar disponible para getTransaction.
      let row: Row | null = null;
      for (let i = 0; i < (body.signature ? 4 : 1); i++) {
        row = await parseTx(sig);
        if (row || !body.signature) break;
        await new Promise((r) => setTimeout(r, 1_500));
      }
      if (!row) continue;
      const { error } = await db.from("activity").upsert(row, { onConflict: "tx_signature", ignoreDuplicates: true });
      if (!error) saved.push(row);
    }
    return json(200, { checked: signatures.length, saved });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("record-activity:", message);
    return json(500, { error: message.slice(0, 200) });
  }
});
