// Prueba end-to-end del inversor contra devnet:
// faucet -> invertir -> una tienda retira (la comision sube el valor) -> ventas -> retirar todo.
// Uso (desde alicuota/app):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=... node scripts/e2e-investor.mjs
import anchor from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAccount, getAssociatedTokenAddressSync, getMint,
} from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
const st = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const c = new Connection("https://api.devnet.solana.com", "confirmed");
const U = 1e6;
const pool = new PublicKey(st.pool), vault = new PublicKey(st.vault), mint = new PublicKey(st.usdcMint), pid = new PublicKey(idl.address);
const shareMint = PublicKey.findProgramAddressSync([Buffer.from("shares"), pool.toBuffer()], pid)[0];

function key(name) {
  const p = path.join(os.homedir(), ".config/solana", name);
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}
const call = (fn, body) => fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
  method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, body: JSON.stringify(body),
}).then((r) => r.json());

async function navInfo() {
  const p = await new Program(idl, new AnchorProvider(c, new Wallet(Keypair.generate()), {})).account.pool.fetch(pool);
  const v = Number((await getAccount(c, vault)).amount);
  const nav = v + Math.max(0, Number(p.totalDeployed) - Number(p.totalCollected));
  const supply = Number((await getMint(c, shareMint)).supply);
  return { nav, supply, price: nav / supply };
}

const investor = key("alicuota-test-investor.json");
const prog = new Program(idl, new AnchorProvider(c, new Wallet(investor), { commitment: "confirmed" }));
const usdcAta = getAssociatedTokenAddressSync(mint, investor.publicKey);
const sharesAta = getAssociatedTokenAddressSync(shareMint, investor.publicKey);
const accounts = { investor: investor.publicKey, pool, usdcMint: mint, vault, shareMint, investorUsdc: usdcAta, investorShares: sharesAta, tokenProgram: TOKEN_PROGRAM_ID };
const bal = async (a) => { try { return Number((await getAccount(c, a)).amount); } catch { return 0; } };

console.log("Inversor de prueba:", investor.publicKey.toBase58());
console.log("1) Faucet:", JSON.stringify(await call("faucet-usdc", { wallet: investor.publicKey.toBase58() })));
const before = await bal(usdcAta);
let n = await navInfo();
console.log(`   saldo ${before / U} USDC · valor por participacion ${n.price.toFixed(6)}`);

const sig1 = await prog.methods.deposit(new BN(300 * U)).accountsPartial(accounts)
  .preInstructions([createAssociatedTokenAccountIdempotentInstruction(investor.publicKey, sharesAta, investor.publicKey, shareMint)]).rpc();
const shares = await bal(sharesAta);
console.log(`2) Invirtio 300 USDC -> ${shares / U} participaciones · tx ${sig1}`);

// 3) Una tienda retira: la comision (5 %) se devenga y sube el valor del fondo.
const merchant = key("alicuota-mock-normal.json");
const mprog = new Program(idl, new AnchorProvider(c, new Wallet(merchant), { commitment: "confirmed" }));
const advance = PublicKey.findProgramAddressSync([Buffer.from("advance"), pool.toBuffer(), merchant.publicKey.toBuffer()], pid)[0];
const mAta = getAssociatedTokenAddressSync(mint, merchant.publicKey);
const sig2 = await mprog.methods.drawAdvance(new BN(100 * U))
  .accountsPartial({ merchant: merchant.publicKey, pool, advance, usdcMint: mint, vault, merchantTokenAccount: mAta, tokenProgram: TOKEN_PROGRAM_ID }).rpc();
n = await navInfo();
console.log(`3) Andina Trend retiro 100 USDC (+5 de comision) · valor por participacion ${n.price.toFixed(6)} · tx ${sig2}`);

// 4) Ventas verificadas de la tienda (por el mismo camino firmado del webhook).
const { data: stores } = await fetch(`${SUPABASE_URL}/rest/v1/stores?select=id&merchant_pubkey=eq.${merchant.publicKey.toBase58()}`, { headers: { apikey: SUPABASE_ANON_KEY } }).then(async (r) => ({ data: await r.json() }));
for (let i = 0; i < 2; i++) {
  const r = await call("simulate-sale", { store_id: stores[0].id, amount_pen: 500, kind: "approved" });
  console.log(`4) Venta S/ 500 -> HTTP ${r.results?.[0]?.status} alicuota ${r.results?.[0]?.body?.retained_usdc} USDC`);
}

const sig3 = await prog.methods.withdraw(new BN(shares)).accountsPartial(accounts).rpc();
const after = await bal(usdcAta);
console.log(`5) Retiro todo: recibio ${(after - (before - 300 * U)) / U} USDC por 300 invertidos · tx ${sig3}`);
