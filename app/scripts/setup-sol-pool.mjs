// Fondo del MVP en SOL de devnet (wrapped SOL), con su token de participacion.
// Uso (desde alicuota/app):  node scripts/setup-sol-pool.mjs [SOL_INICIAL=0.4]
//
// - Admin: ~/.config/solana/alicuota-server-admin-sol.json (su llave se carga en Supabase).
// - Mismo oraculo que antes. El programa no cambia: el "token del fondo" es wSOL.
// - El admin deposita la liquidez inicial con `deposit` (envolviendo SOL en la misma transaccion).
// Idempotente. Escribe solo direcciones publicas en scripts/devnet.json.

import anchor from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, NATIVE_MINT, TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createSyncNativeInstruction,
  getAssociatedTokenAddressSync, getMint,
} from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const keys = path.join(os.homedir(), ".config", "solana");
const load = (n) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(keys, n), "utf8"))));
const INITIAL_SOL = Number(process.argv[2] ?? 0.4);

const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const admin = load("alicuota-server-admin-sol.json");
const oracle = load("alicuota-oracle.json");
const outFile = path.join(here, "devnet.json");
const prev = JSON.parse(fs.readFileSync(outFile, "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const programId = new PublicKey(idl.address);
const program = new Program(idl, new AnchorProvider(connection, new Wallet(admin), { commitment: "confirmed" }));
const pda = (...s) => PublicKey.findProgramAddressSync(s, programId)[0];

const mint = NATIVE_MINT;
const pool = pda(Buffer.from("pool"), admin.publicKey.toBuffer());
const vault = pda(Buffer.from("vault"), pool.toBuffer());
const shareMint = pda(Buffer.from("shares"), pool.toBuffer());

if (!(await connection.getAccountInfo(pool))) {
  const sig = await program.methods.initializePool(oracle.publicKey)
    .accountsPartial({ admin: admin.publicKey, pool, usdcMint: mint, vault, tokenProgram: TOKEN_PROGRAM_ID })
    .rpc();
  console.log("Fondo SOL creado:", pool.toBase58(), sig);
}
if (!(await connection.getAccountInfo(shareMint))) {
  const sig = await program.methods.initShareMint()
    .accountsPartial({
      admin: admin.publicKey, pool, vault, shareMint,
      adminShares: getAssociatedTokenAddressSync(shareMint, admin.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
  console.log("Token de participacion:", shareMint.toBase58(), sig);
}

const supply = Number((await getMint(connection, shareMint)).supply);
if (supply === 0 && INITIAL_SOL > 0) {
  const lamports = Math.round(INITIAL_SOL * LAMPORTS_PER_SOL);
  const wsol = getAssociatedTokenAddressSync(mint, admin.publicKey);
  const shares = getAssociatedTokenAddressSync(shareMint, admin.publicKey);
  const sig = await program.methods.deposit(new BN(lamports))
    .accountsPartial({
      investor: admin.publicKey, pool, usdcMint: mint, vault, shareMint,
      investorUsdc: wsol, investorShares: shares, tokenProgram: TOKEN_PROGRAM_ID,
    })
    .preInstructions([
      createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, wsol, admin.publicKey, mint),
      SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: wsol, lamports }),
      createSyncNativeInstruction(wsol),
    ])
    .postInstructions([createCloseAccountInstruction(wsol, admin.publicKey, admin.publicKey)])
    .rpc();
  console.log(`Liquidez inicial: ${INITIAL_SOL} SOL`, sig);
}

const legacy = prev.legacy ? [prev.legacy].flat() : [];
if (prev.pool && prev.pool !== pool.toBase58()) {
  legacy.push({
    note: "Fondo en USDC de prueba (MVP anterior). Ya no lo usa la app.",
    admin: prev.serverAdmin, pool: prev.pool, vault: prev.vault, usdcMint: prev.usdcMint, shareMint: prev.shareMint,
  });
}
const out = {
  cluster: "devnet",
  programId: programId.toBase58(),
  poolMint: mint.toBase58(),
  poolMintSymbol: "wSOL",
  symbolicRate: { usdPerSol: 500, penPerUsd: 3.75 },
  oracle: oracle.publicKey.toBase58(),
  serverAdmin: admin.publicKey.toBase58(),
  pool: pool.toBase58(),
  vault: vault.toBase58(),
  shareMint: shareMint.toBase58(),
  legacy,
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
console.log({ admin: out.serverAdmin, pool: out.pool, participaciones: Number((await getMint(connection, shareMint)).supply) / 1e6 });
