// Revincula una tienda archivada al fondo actual: abre su linea en la cadena (approve_advance,
// firma el admin del fondo) + 0,01 SOL para comisiones. Luego hay que reactivar su fila en Supabase.
// Uso (desde alicuota/app):
//   node scripts/relink-store.mjs <wallet> <cupo_SOL> <max_SOL> <alicuota_bps> <puntaje>
import anchor from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const st = JSON.parse(fs.readFileSync(path.join(here, "devnet.json"), "utf8"));
const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const [wallet, limit, max, retention, score] = process.argv.slice(2);
if (!score) throw new Error("Uso: relink-store.mjs <wallet> <cupo_SOL> <max_SOL> <alicuota_bps> <puntaje>");

const c = new Connection("https://api.devnet.solana.com", "confirmed");
const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana/alicuota-server-admin-sol.json"), "utf8"))),
);
if (admin.publicKey.toBase58() !== st.serverAdmin) throw new Error("La llave no es la del admin del fondo actual");
const program = new Program(idl, new AnchorProvider(c, new Wallet(admin), { commitment: "confirmed" }));
const pool = new PublicKey(st.pool);
const merchant = new PublicKey(wallet);
const advance = PublicKey.findProgramAddressSync(
  [Buffer.from("advance"), pool.toBuffer(), merchant.toBuffer()],
  new PublicKey(idl.address),
)[0];

if (await c.getAccountInfo(advance)) {
  console.log("La wallet ya tiene linea en el fondo actual:", advance.toBase58());
} else {
  const L = LAMPORTS_PER_SOL;
  const sig = await program.methods
    .approveAdvance(
      new BN(Math.round(Number(limit) * L)),
      new BN(Math.round(Number(max) * L)),
      1_000, // el cupo sube 10 % de cada venta
      500, // comision 5 % por retiro
      Number(retention),
      Math.round(Number(score) * 10),
    )
    .accountsPartial({ admin: admin.publicKey, pool, merchant, advance })
    .postInstructions([SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: merchant, lamports: 0.01 * L })])
    .rpc();
  console.log(`Linea abierta: ${advance.toBase58()} · cupo ${limit} SOL (max ${max}) · tx ${sig}`);
}
