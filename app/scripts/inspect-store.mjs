// Muestra la linea de una tienda en devnet: datos, saldos y ultimas transacciones.
// Uso: node scripts/inspect-store.mjs <wallet-de-la-tienda>
import anchor from "@anchor-lang/core";
import { Connection, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, getAccount } from "@solana/spl-token";
import fs from "node:fs";
const app = new URL("..", import.meta.url).pathname;
const idl = JSON.parse(fs.readFileSync(app + "/src/idl/alicuota.json", "utf8"));
const st = JSON.parse(fs.readFileSync(app + "/scripts/devnet.json", "utf8"));
const c = new Connection("https://api.devnet.solana.com", "confirmed");
const prog = new anchor.Program(idl, new anchor.AnchorProvider(c, new anchor.Wallet(anchor.web3.Keypair.generate()), {}));
const m = new PublicKey(process.argv[2]);
const pool = new PublicKey(st.pool), pid = new PublicKey(idl.address), mint = new PublicKey(st.usdcMint);
const adv = PublicKey.findProgramAddressSync([Buffer.from("advance"), pool.toBuffer(), m.toBuffer()], pid)[0];
const a = await prog.account.advance.fetch(adv);
const U = 1e6;
console.log("advance", adv.toBase58());
console.log({ pool: a.pool.toBase58(), merchant: a.merchant.toBase58(), cupo: +a.creditLimit/U, max: +a.maxCreditLimit/U, crecimientoBps: a.creditGrowthBps, comisionBps: a.feeBps, alicuotaBps: a.retentionBps, puntaje: a.riskScore/10, retirado: +a.principal/U, deuda: (+a.totalDue - +a.repaid)/U, pagado: +a.repaid/U, ventas: a.salesCount, estado: Object.keys(a.status)[0] });
console.log("SOL tienda", (await c.getBalance(m)) / LAMPORTS_PER_SOL);
try { console.log("USDC tienda", Number((await getAccount(c, getAssociatedTokenAddressSync(mint, m))).amount)/U); } catch { console.log("USDC tienda: sin cuenta todavía"); }
for (const [label, addr] of [["tienda", m], ["linea", adv]]) {
  const sigs = await c.getSignaturesForAddress(addr, { limit: 10 });
  console.log(`firmas (${label}):`); for (const s of sigs) console.log(" ", s.signature, new Date(s.blockTime*1000).toISOString(), s.err ? "ERROR" : "ok");
}
