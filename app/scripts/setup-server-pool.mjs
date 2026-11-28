// Crea el fondo del MVP con una llave de admin exclusiva del servidor.
// Uso (desde alicuota/app):  node scripts/setup-server-pool.mjs
//
// - ~/.config/solana/id.json (billetera de despliegue) solo paga SOL y acuna USDC de prueba;
//   nunca se sube a ningun servidor.
// - ~/.config/solana/alicuota-server-admin.json: admin del fondo nuevo. Su llave privada se carga
//   en Supabase (SERVER_ADMIN_SECRET_KEY) para que onboard-store abra lineas.
// Idempotente. Escribe solo direcciones publicas en scripts/devnet.json.

import anchor from "@anchor-lang/core";
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getOrCreateAssociatedTokenAccount, mintTo, getAccount } from "@solana/spl-token";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const here = path.dirname(fileURLToPath(import.meta.url));
const keysDir = path.join(os.homedir(), ".config", "solana");
const outFile = path.join(here, "devnet.json");
const U = 1_000_000;
const DEPOSIT = 5_000;

function loadKey(name, create = false) {
  const p = path.join(keysDir, name);
  if (!fs.existsSync(p)) {
    if (!create) throw new Error(`Falta ${p}`);
    const kp = Keypair.generate();
    fs.writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log(`Nueva llave ${name}: ${kp.publicKey.toBase58()}`);
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const deployer = loadKey("id.json");
const serverAdmin = loadKey("alicuota-server-admin.json", true);
const oracle = loadKey("alicuota-oracle.json");
const state = JSON.parse(fs.readFileSync(outFile, "utf8"));
const mint = new PublicKey(state.usdcMint);

const idl = JSON.parse(fs.readFileSync(path.join(here, "..", "src", "idl", "alicuota.json"), "utf8"));
const programId = new PublicKey(idl.address);
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
const program = new Program(idl, new AnchorProvider(connection, new Wallet(serverAdmin), { commitment: "confirmed" }));

async function main() {
  // SOL para comisiones, renta de lineas y los 0,05 SOL que recibe cada tienda nueva.
  const bal = await connection.getBalance(serverAdmin.publicKey);
  if (bal < 1 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: serverAdmin.publicKey, lamports: 1.5 * LAMPORTS_PER_SOL }),
    );
    await sendAndConfirmTransaction(connection, tx, [deployer]);
    console.log("Enviados 1,5 SOL al admin del servidor");
  }

  // USDC de prueba para el deposito inicial (la billetera de despliegue es la autoridad del mint).
  const adminAta = (await getOrCreateAssociatedTokenAccount(connection, deployer, mint, serverAdmin.publicKey)).address;
  const pool = pda(Buffer.from("pool"), serverAdmin.publicKey.toBuffer());
  const vault = pda(Buffer.from("vault"), pool.toBuffer());

  if (!(await connection.getAccountInfo(pool))) {
    if ((await getAccount(connection, adminAta)).amount < BigInt(DEPOSIT * U)) {
      await mintTo(connection, deployer, mint, adminAta, deployer, DEPOSIT * U);
      console.log(`Acunados ${DEPOSIT} USDC de prueba`);
    }
    const s1 = await program.methods.initializePool(oracle.publicKey)
      .accountsPartial({ admin: serverAdmin.publicKey, pool, usdcMint: mint, vault, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log("Fondo creado:", s1);
    const s2 = await program.methods.fundPool(new BN(DEPOSIT * U))
      .accountsPartial({ funder: serverAdmin.publicKey, pool, usdcMint: mint, vault, funderTokenAccount: adminAta, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    console.log(`Deposito de ${DEPOSIT} USDC:`, s2);
  } else {
    console.log("El fondo ya existe:", pool.toBase58());
  }

  const out = {
    cluster: "devnet",
    programId: programId.toBase58(),
    usdcMint: mint.toBase58(),
    oracle: oracle.publicKey.toBase58(),
    serverAdmin: serverAdmin.publicKey.toBase58(),
    pool: pool.toBase58(),
    vault: vault.toBase58(),
    legacy: state.legacy ?? {
      note: "Primer fondo (admin = billetera de despliegue). Ya no lo usa la app.",
      admin: state.admin,
      pool: state.pool,
      vault: state.vault,
      demoMerchant: state.demoMerchant,
      demoAdvance: state.demoAdvance,
    },
  };
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  const p = await program.account.pool.fetch(pool);
  console.log({ admin: serverAdmin.publicKey.toBase58(), pool: pool.toBase58(), depositado: +p.totalDeposited / U });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
