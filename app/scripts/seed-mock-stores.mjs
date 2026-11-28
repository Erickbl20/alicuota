// Precarga 3 tiendas mockup (buena, normal, mala) pasando por la misma Edge Function de alta,
// Fondo en SOL: las mockup no retiran.
// Uso (desde alicuota/app):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=... node scripts/seed-mock-stores.mjs
// Llaves de las tiendas mockup: ~/.config/solana/alicuota-mock-<perfil>.json (fuera del repo).

import anchor from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const keysDir = path.join(os.homedir(), ".config", "solana");
const U = 1_000_000;

const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Define SUPABASE_URL y SUPABASE_ANON_KEY");

const state = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const mint = new PublicKey(state.poolMint ?? state.usdcMint);
const pool = new PublicKey(state.pool);
const programId = new PublicKey(idl.address);

// Las tiendas mockup no retiran (solo las tiendas reales retiran SOL del fondo).
const MOCKS = [
  { profile: "buena", name: "Kawsay Hogar", draw: 0 },
  { profile: "normal", name: "Andina Trend", draw: 0 },
  { profile: "mala", name: "Promo Flash", draw: 0 },
];

function loadOrCreate(name) {
  const p = path.join(keysDir, name);
  if (!fs.existsSync(p)) {
    const kp = Keypair.generate();
    fs.writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

async function onboard(name, wallet, profile) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/onboard-store`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ name, wallet, profile, mock: true }),
  });
  return { status: res.status, body: await res.json() };
}

async function draw(merchant, amount) {
  const program = new Program(idl, new AnchorProvider(connection, new Wallet(merchant), { commitment: "confirmed" }));
  const advance = PublicKey.findProgramAddressSync([Buffer.from("advance"), pool.toBuffer(), merchant.publicKey.toBuffer()], programId)[0];
  const vault = PublicKey.findProgramAddressSync([Buffer.from("vault"), pool.toBuffer()], programId)[0];
  const ata = getAssociatedTokenAddressSync(mint, merchant.publicKey);
  return program.methods.drawAdvance(new BN(amount * U))
    .accountsPartial({ merchant: merchant.publicKey, pool, advance, usdcMint: mint, vault, merchantTokenAccount: ata, tokenProgram: TOKEN_PROGRAM_ID })
    .preInstructions([createAssociatedTokenAccountIdempotentInstruction(merchant.publicKey, ata, merchant.publicKey, mint)])
    .rpc();
}

for (const m of MOCKS) {
  const kp = loadOrCreate(`alicuota-mock-${m.profile}.json`);
  const r = await onboard(m.name, kp.publicKey.toBase58(), m.profile);
  if (r.status === 409) {
    console.log(`${m.name}: ya existia (${r.body.store_id})`);
    continue;
  }
  if (r.status !== 200) {
    console.log(`${m.name}: error ${r.status}`, r.body);
    continue;
  }
  console.log(`${m.name} (${m.profile}): puntaje ${r.body.score} -> ${r.body.decision}` +
    (r.body.credit_limit_sol ? `, linea ${r.body.credit_limit_sol} SOL` : ""));
  if (r.body.decision === "approved" && m.draw > 0) {
    const amount = Math.min(m.draw, Math.floor(r.body.credit_limit_usdc * 0.8));
    const sig = await draw(kp, amount);
    console.log(`  retiro de ${amount} USDC: ${sig}`);
  }
}
