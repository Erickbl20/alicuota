// Prueba end-to-end del MVP en SOL de devnet:
// inversor invierte 1 SOL -> alta de una tienda real -> retiro a su wallet (SOL nativo) ->
// ventas (aprobadas, reembolso, contracargo, duplicado, firma falsa) -> inversor retira con ganancia.
// Uso (desde alicuota/app):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=... node scripts/e2e-sol.mjs
import anchor from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  NATIVE_MINT, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createSyncNativeInstruction, getAccount, getAssociatedTokenAddressSync, getMint,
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
const L = LAMPORTS_PER_SOL;
const pool = new PublicKey(st.pool), vault = new PublicKey(st.vault), shareMint = new PublicKey(st.shareMint), pid = new PublicKey(idl.address);
const keys = path.join(os.homedir(), ".config/solana");
const key = (n) => {
  const p = path.join(keys, n);
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
};
const call = (fn, body) => fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
  method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json() }));
const fmt = (l) => (l / L).toFixed(6);
async function nav() {
  const p = await new Program(idl, new AnchorProvider(c, new Wallet(Keypair.generate()), {})).account.pool.fetch(pool);
  const v = Number((await getAccount(c, vault)).amount);
  return { nav: v + Math.max(0, Number(p.totalDeployed) - Number(p.totalCollected)), supply: Number((await getMint(c, shareMint)).supply), vault: v };
}
async function fund(to, sol) {
  const have = await c.getBalance(to);
  if (have >= sol * L) return;
  const deployer = key("id.json");
  await sendAndConfirmTransaction(c, new Transaction().add(SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: to, lamports: Math.round(sol * L - have) })), [deployer]);
}

// 1) Inversor invierte 1 SOL (envuelve SOL -> wSOL en la misma transaccion).
const inv = key("alicuota-test-investor.json");
await fund(inv.publicKey, 1.05);
const ip = new Program(idl, new AnchorProvider(c, new Wallet(inv), { commitment: "confirmed" }));
const iW = getAssociatedTokenAddressSync(NATIVE_MINT, inv.publicKey), iS = getAssociatedTokenAddressSync(shareMint, inv.publicKey);
const iAcc = { investor: inv.publicKey, pool, usdcMint: NATIVE_MINT, vault, shareMint, investorUsdc: iW, investorShares: iS, tokenProgram: TOKEN_PROGRAM_ID };
const invBefore = await c.getBalance(inv.publicKey);
const s1 = await ip.methods.deposit(new BN(1 * L)).accountsPartial(iAcc).preInstructions([
  createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iW, inv.publicKey, NATIVE_MINT),
  SystemProgram.transfer({ fromPubkey: inv.publicKey, toPubkey: iW, lamports: 1 * L }),
  createSyncNativeInstruction(iW),
  createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iS, inv.publicKey, shareMint),
]).postInstructions([createCloseAccountInstruction(iW, inv.publicKey, inv.publicKey)]).rpc();
const shares = Number((await getAccount(c, iS)).amount);
let n = await nav();
console.log(`1) Inversor ${inv.publicKey.toBase58()} invirtio 1 SOL -> ${shares / 1e6} participaciones · valor fondo ${fmt(n.nav)} SOL · tx ${s1}`);

// 2) Alta de una tienda real (no mockup) por la Edge Function.
const store = key("alicuota-test-store.json");
const on = await call("onboard-store", { name: "Tienda Real E2E", wallet: store.publicKey.toBase58(), profile: "buena" });
const storeId = on.body.store_id;
console.log(`2) Alta: HTTP ${on.status} · ${on.body.decision} · puntaje ${on.body.score} · cupo ${on.body.credit_limit_sol} SOL · tx ${on.body.signature ?? "-"}`);

// 3) La tienda retira 0,5 SOL: llega como SOL nativo (desenvuelve en la misma transaccion).
const sp = new Program(idl, new AnchorProvider(c, new Wallet(store), { commitment: "confirmed" }));
const sW = getAssociatedTokenAddressSync(NATIVE_MINT, store.publicKey);
const advance = PublicKey.findProgramAddressSync([Buffer.from("advance"), pool.toBuffer(), store.publicKey.toBuffer()], pid)[0];
const storeBefore = await c.getBalance(store.publicKey);
const s3 = await sp.methods.drawAdvance(new BN(0.5 * L)).accountsPartial({
  merchant: store.publicKey, pool, advance, usdcMint: NATIVE_MINT, vault, merchantTokenAccount: sW, tokenProgram: TOKEN_PROGRAM_ID,
}).preInstructions([createAssociatedTokenAccountIdempotentInstruction(store.publicKey, sW, store.publicKey, NATIVE_MINT)])
  .postInstructions([createCloseAccountInstruction(sW, store.publicKey, store.publicKey)]).rpc();
const storeAfter = await c.getBalance(store.publicKey);
n = await nav();
console.log(`3) Tienda retiro 0,5 SOL -> su saldo nativo subio ${fmt(storeAfter - storeBefore)} SOL · valor fondo ${fmt(n.nav)} (comision devengada) · tx ${s3}`);

// 4) Ventas por el camino verificado (simulate-sale -> mp-webhook firmado).
for (const [kind, pen] of [["approved", 500], ["approved", 500], ["approved", 500], ["refund", 99], ["chargeback", 119]]) {
  const r = await call("simulate-sale", { store_id: storeId, amount_pen: pen, kind });
  const b = r.body.results?.[0]?.body ?? r.body;
  console.log(`4) ${kind} S/ ${pen}: HTTP ${r.body.results?.[0]?.status ?? r.status} · alicuota ${b.retained_usdc ?? 0} SOL · puntaje ${b.score ?? "-"}`);
}
const dup = await call("simulate-sale", { store_id: storeId, amount_pen: 99, kind: "approved", attack: "duplicate" });
console.log(`4) duplicado: 1ro HTTP ${dup.body.results[0].status}, 2do ${JSON.stringify(dup.body.results[1].body)}`);
const bad = await call("simulate-sale", { store_id: storeId, amount_pen: 99, kind: "approved", attack: "bad_signature" });
console.log(`4) firma falsa: HTTP ${bad.body.results[0].status} ${JSON.stringify(bad.body.results[0].body)}`);

// 5) El inversor retira lo maximo que permite la liquidez (el resto esta prestado a la tienda).
n = await nav();
const value = Math.floor((shares * n.nav) / n.supply);
const burn = value <= n.vault ? shares : Math.floor((n.vault * n.supply) / n.nav) - 1;
const s5 = await ip.methods.withdraw(new BN(burn)).accountsPartial(iAcc)
  .preInstructions([createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iW, inv.publicKey, NATIVE_MINT)])
  .postInstructions([createCloseAccountInstruction(iW, inv.publicKey, inv.publicKey)]).rpc();
const invAfter = await c.getBalance(inv.publicKey);
const left = Number((await getAccount(c, iS)).amount);
const leftValue = Math.floor((left * n.nav) / n.supply);
console.log(`5) Inversor retiro ${fmt(invAfter - (invBefore - 1 * L))} SOL nativo y le quedan ${fmt(leftValue)} SOL en el fondo` +
  ` -> total ${fmt(invAfter - (invBefore - 1 * L) + leftValue)} SOL por 1 SOL invertido · tx ${s5}`);
