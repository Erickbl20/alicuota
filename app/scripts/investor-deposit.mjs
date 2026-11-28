// Invierte SOL en el fondo desde una llave local (envuelve SOL -> wSOL en la misma transaccion).
// Uso (desde alicuota/app): node scripts/investor-deposit.mjs <SOL> [archivo-de-llave=alicuota-test-investor.json]
import anchor from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  NATIVE_MINT, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createSyncNativeInstruction, getAssociatedTokenAddressSync,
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
const lamports = Math.round(Number(process.argv[2]) * LAMPORTS_PER_SOL);
const inv = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana", process.argv[3] ?? "alicuota-test-investor.json"), "utf8"))));
const pool = new PublicKey(st.pool), vault = new PublicKey(st.vault), shareMint = new PublicKey(st.shareMint);
const iW = getAssociatedTokenAddressSync(NATIVE_MINT, inv.publicKey), iS = getAssociatedTokenAddressSync(shareMint, inv.publicKey);
const prog = new Program(idl, new AnchorProvider(c, new Wallet(inv), { commitment: "confirmed" }));
const sig = await prog.methods.deposit(new BN(lamports)).accountsPartial({
  investor: inv.publicKey, pool, usdcMint: NATIVE_MINT, vault, shareMint, investorUsdc: iW, investorShares: iS, tokenProgram: TOKEN_PROGRAM_ID,
}).preInstructions([
  createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iW, inv.publicKey, NATIVE_MINT),
  SystemProgram.transfer({ fromPubkey: inv.publicKey, toPubkey: iW, lamports }),
  createSyncNativeInstruction(iW),
  createAssociatedTokenAccountIdempotentInstruction(inv.publicKey, iS, inv.publicKey, shareMint),
]).postInstructions([createCloseAccountInstruction(iW, inv.publicKey, inv.publicKey)]).rpc();
console.log(`Invertidos ${lamports / LAMPORTS_PER_SOL} SOL desde ${inv.publicKey.toBase58()} · tx ${sig}`);
