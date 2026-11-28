// Retira del fondo lo maximo disponible para una wallet de inversor (limitado por la liquidez).
// Uso (desde alicuota/app): node scripts/investor-withdraw.mjs [archivo-de-llave=alicuota-test-investor.json]
import anchor from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  NATIVE_MINT, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  getAccount, getAssociatedTokenAddressSync, getMint,
} from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const st = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const c = new Connection("https://api.devnet.solana.com", "confirmed");
const L = LAMPORTS_PER_SOL;
const pool = new PublicKey(st.pool), vault = new PublicKey(st.vault), shareMint = new PublicKey(st.shareMint);
const inv = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana", process.argv[2] ?? "alicuota-test-investor.json"), "utf8"))));
const prog = new Program(idl, new AnchorProvider(c, new Wallet(inv), { commitment: "confirmed" }));
const iW = getAssociatedTokenAddressSync(NATIVE_MINT, inv.publicKey), iS = getAssociatedTokenAddressSync(shareMint, inv.publicKey);

const p = await prog.account.pool.fetch(pool);
const vaultBal = Number((await getAccount(c, vault)).amount);
const nav = vaultBal + Math.max(0, Number(p.totalDeployed) - Number(p.totalCollected));
const supply = Number((await getMint(c, shareMint)).supply);
const shares = Number((await getAccount(c, iS)).amount);
const value = Math.floor((shares * nav) / supply);
const burn = value <= vaultBal ? shares : Math.floor((vaultBal * supply) / nav) - 1;
console.log(`Posicion: ${shares / 1e6} participaciones = ${(value / L).toFixed(6)} SOL · liquidez del fondo ${(vaultBal / L).toFixed(6)} SOL`);

const before = await c.getBalance(inv.publicKey);
const sig = await prog.methods.withdraw(new BN(burn)).accountsPartial({
  investor: inv.publicKey, pool, usdcMint: NATIVE_MINT, vault, shareMint, investorUsdc: iW, investorShares: iS, tokenProgram: TOKEN_PROGRAM_ID,
}).preInstructions([createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iW, inv.publicKey, NATIVE_MINT)])
  .postInstructions([createCloseAccountInstruction(iW, inv.publicKey, inv.publicKey)]).rpc();
const after = await c.getBalance(inv.publicKey);
const left = Number((await getAccount(c, iS)).amount);
const leftValue = Math.floor((left * nav) / supply);
console.log(`Retiro: +${((after - before) / L).toFixed(6)} SOL nativo a la wallet · tx ${sig}`);
console.log(`Queda en el fondo: ${left / 1e6} participaciones = ${(leftValue / L).toFixed(6)} SOL (se libera cuando las tiendas paguen)`);
console.log(`Total para el inversor: ${(((after - before) + leftValue) / L).toFixed(6)} SOL por 1 SOL invertido`);
