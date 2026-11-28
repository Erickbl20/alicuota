// Activa el token de participacion del fondo (init_share_mint). Una sola vez, tras actualizar el programa.
// El capital que ya estaba en el fondo queda como participaciones del admin del servidor (1 = 1 USDC).
// Uso (desde alicuota/app):  node scripts/init-shares.mjs

import anchor from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, getMint } from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const state = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana/alicuota-server-admin.json"), "utf8"))),
);
const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const program = new Program(idl, new AnchorProvider(connection, new Wallet(admin), { commitment: "confirmed" }));
const programId = new PublicKey(idl.address);
const pool = new PublicKey(state.pool);
const vault = new PublicKey(state.vault);
const shareMint = PublicKey.findProgramAddressSync([Buffer.from("shares"), pool.toBuffer()], programId)[0];

if (await connection.getAccountInfo(shareMint)) {
  console.log("El token de participacion ya existe:", shareMint.toBase58());
} else {
  const sig = await program.methods.initShareMint()
    .accountsPartial({
      admin: admin.publicKey,
      pool,
      vault,
      shareMint,
      adminShares: getAssociatedTokenAddressSync(shareMint, admin.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
  console.log("Token de participacion creado:", shareMint.toBase58(), sig);
}
const m = await getMint(connection, shareMint);
console.log("Participaciones emitidas:", Number(m.supply) / 1e6);
state.shareMint = shareMint.toBase58();
fs.writeFileSync(path.join(here, "devnet.json"), JSON.stringify(state, null, 2) + "\n");
