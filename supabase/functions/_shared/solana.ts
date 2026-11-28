// Utilidades de Solana para las Edge Functions (sin Anchor: instrucciones armadas desde el IDL).
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "npm:@solana/web3.js@1.99.0";

export { PublicKey };

export const PROGRAM_ID = new PublicKey("3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou");
export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

// Discriminadores del IDL.
const DISC = {
  recordSale: [224, 117, 233, 68, 233, 154, 0, 29],
  approveAdvance: [140, 4, 64, 237, 171, 209, 144, 231],
  advanceAccount: [66, 25, 217, 133, 38, 192, 224, 218],
};
// SaleReceipt: 8 disc + advance(32) + payment_id(8) + sale_amount(8) -> retained en el offset 56.
const RECEIPT_RETAINED_OFFSET = 56;

export function env(k: string, required = true) {
  const v = Deno.env.get(k);
  if (required && !v) throw new Error(`Falta el secreto ${k}`);
  return v ?? "";
}

export function connection() {
  return new Connection(Deno.env.get("SOLANA_RPC_URL") || "https://api.devnet.solana.com", "confirmed");
}

export function keypairFromSecret(name: string) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(env(name))));
}

const enc = (s: string) => new TextEncoder().encode(s);
export const pda = (...seeds: Uint8Array[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

export function u64le(n: bigint) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}

function u16le(n: number) {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
}

function concat(...parts: (number[] | Uint8Array)[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Token del fondo: wSOL en el MVP (POOL_MINT); USDC_MINT queda como respaldo del MVP anterior. */
export function poolAccounts() {
  const admin = new PublicKey(env("POOL_ADMIN"));
  const mint = new PublicKey(Deno.env.get("POOL_MINT") || env("USDC_MINT"));
  const pool = pda(enc("pool"), admin.toBytes());
  const vault = pda(enc("vault"), pool.toBytes());
  return { admin, mint, pool, vault };
}

export function advancePda(pool: PublicKey, merchant: PublicKey) {
  return pda(enc("advance"), pool.toBytes(), merchant.toBytes());
}

export function ata(owner: PublicKey, mint: PublicKey) {
  return PublicKey.findProgramAddressSync([owner.toBytes(), TOKEN_PROGRAM_ID.toBytes(), mint.toBytes()], ATA_PROGRAM_ID)[0];
}

// deno-lint-ignore no-explicit-any
const data = (u: Uint8Array) => u as any;

export const NATIVE_MINT = new PublicKey("So11111111111111111111111111111111111111112");

/**
 * record_sale firmada por el oraculo. Devuelve la firma y lo retenido (unidades base).
 * Si el fondo opera en wSOL, en la misma transaccion el oraculo envuelve el SOL que falta
 * para pagar la alicuota (`wrapLamports`, lo maximo que se puede retener en esta venta).
 */
export async function recordSale(merchant: PublicKey, paymentId: bigint, saleUnits: bigint, wrapLamports = 0n) {
  const conn = connection();
  const oracle = keypairFromSecret("ORACLE_SECRET_KEY");
  const { mint, pool, vault } = poolAccounts();
  const operatorAta = ata(oracle.publicKey, mint);
  const pre: TransactionInstruction[] = [];
  if (mint.equals(NATIVE_MINT) && wrapLamports > 0n) {
    const info = await conn.getParsedAccountInfo(operatorAta, "confirmed");
    // deno-lint-ignore no-explicit-any
    const current = BigInt((info.value?.data as any)?.parsed?.info?.tokenAmount?.amount ?? "0");
    const missing = wrapLamports > current ? wrapLamports - current : 0n;
    pre.push(createAtaIdempotent(oracle.publicKey, operatorAta, oracle.publicKey, mint));
    if (missing > 0n) {
      pre.push(SystemProgram.transfer({ fromPubkey: oracle.publicKey, toPubkey: operatorAta, lamports: missing }));
      pre.push(syncNative(operatorAta));
    }
  }
  const advance = advancePda(pool, merchant);
  const receipt = pda(enc("sale"), advance.toBytes(), u64le(paymentId));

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
    data: data(concat(DISC.recordSale, u64le(paymentId), u64le(saleUnits))),
  });
  const signature = await sendAndConfirmTransaction(conn, new Transaction().add(...pre, ix), [oracle], { commitment: "confirmed" });
  const acc = await conn.getAccountInfo(receipt, "confirmed");
  const retained = acc
    ? new DataView(acc.data.buffer, acc.data.byteOffset).getBigUint64(RECEIPT_RETAINED_OFFSET, true)
    : 0n;
  return { signature, retained };
}

export type LineParams = {
  creditLimit: bigint;
  maxCreditLimit: bigint;
  growthBps: number;
  feeBps: number;
  retentionBps: number;
  riskScore: number; // en decimas
};

/**
 * approve_advance firmada por el admin del servidor, y en la misma transaccion
 * 0,05 SOL de devnet para que la tienda pague sus comisiones.
 */
export async function approveLine(merchant: PublicKey, p: LineParams, solForFees = 0.05) {
  const conn = connection();
  const admin = keypairFromSecret("SERVER_ADMIN_SECRET_KEY");
  const { pool, admin: poolAdmin } = poolAccounts();
  if (!admin.publicKey.equals(poolAdmin)) throw new Error("SERVER_ADMIN_SECRET_KEY no corresponde a POOL_ADMIN");
  const advance = advancePda(pool, merchant);
  if (await conn.getAccountInfo(advance)) throw new Error("Esta wallet ya tiene una linea en el fondo");

  const approve = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: admin.publicKey, isSigner: true, isWritable: true },
      { pubkey: pool, isSigner: false, isWritable: false },
      { pubkey: merchant, isSigner: false, isWritable: false },
      { pubkey: advance, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: data(concat(
      DISC.approveAdvance,
      u64le(p.creditLimit),
      u64le(p.maxCreditLimit),
      u16le(p.growthBps),
      u16le(p.feeBps),
      u16le(p.retentionBps),
      u16le(p.riskScore),
    )),
  });
  const tx = new Transaction().add(approve);
  if (solForFees > 0) {
    tx.add(SystemProgram.transfer({
      fromPubkey: admin.publicKey,
      toPubkey: merchant,
      lamports: Math.round(solForFees * LAMPORTS_PER_SOL),
    }));
  }
  const signature = await sendAndConfirmTransaction(conn, tx, [admin], { commitment: "confirmed" });
  return { signature, advance: advance.toBase58() };
}

/** Crea la cuenta asociada si no existe (instruccion CreateIdempotent = 1 del programa ATA). */
export function createAtaIdempotent(payer: PublicKey, account: PublicKey, owner: PublicKey, mint: PublicKey) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: data(new Uint8Array([1])),
  });
}

/** SyncNative (instruccion 17 del programa de tokens): actualiza el saldo de wSOL tras recibir SOL. */
export function syncNative(account: PublicKey) {
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [{ pubkey: account, isSigner: false, isWritable: true }],
    data: data(new Uint8Array([17])),
  });
}
