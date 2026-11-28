"use client";

import { useConnection } from "@solana/wallet-adapter-react";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { useCallback, useEffect, useState } from "react";
import { Card, Notice, PageTitle, Stat } from "@/components/ui";
import { useLang } from "@/i18n/client";
import { PROGRAM_ID, explorerAddress } from "@/lib/config";
import { fetchAllAdvances } from "@/lib/data";
import { sol } from "@/lib/format";
import { fetchPool, sharesMintPda, vaultPda, requireChainConfig } from "@/lib/program";
import type { PoolData } from "@/lib/types";

type Snapshot = {
  pool: PoolData;
  lines: number;
  linesWithDebt: number;
  sumDue: number;
  sumRepaid: number;
  sumPrincipal: number;
  sumFees: number;
  holders: number;
  holderShares: number;
  at: Date;
};

/**
 * Transparencia: todo se lee en vivo de Solana (nada de la base de datos) y se comprueba que cuadre.
 * Solo agregados: no se listan tiendas ni wallets.
 */
export default function TransparencyView() {
  const { connection } = useConnection();
  const { tr, lang } = useLang();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { pool: poolKey } = requireChainConfig();
      const [pool, lines, holderAccs] = await Promise.all([
        fetchPool(connection),
        fetchAllAdvances(connection),
        connection.getParsedProgramAccounts(TOKEN_PROGRAM_ID, {
          filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: sharesMintPda(poolKey).toBase58() } }],
        }),
      ]);
      const all = [...lines.values()];
      const amounts = holderAccs
        .map((h) => Number((h.account.data as { parsed: { info: { tokenAmount: { amount: string } } } }).parsed.info.tokenAmount.amount))
        .filter((x) => x > 0);
      setSnap({
        pool,
        lines: all.length,
        linesWithDebt: all.filter((a) => a.totalDue > a.repaid).length,
        sumDue: all.reduce((s, a) => s + a.totalDue, 0),
        sumRepaid: all.reduce((s, a) => s + a.repaid, 0),
        sumPrincipal: all.reduce((s, a) => s + a.principal, 0),
        sumFees: all.reduce((s, a) => s + a.fee, 0),
        holders: amounts.length,
        holderShares: amounts.reduce((s, x) => s + x, 0),
        at: new Date(),
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("No se pudo leer Solana", "Could not read Solana"));
    }
  }, [connection, tr]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  const p = snap?.pool;
  const owed = p ? Math.max(0, p.totalDeployed - p.totalCollected) : 0;
  const checks = snap && p
    ? [
        {
          ok: p.nav === p.vaultBalance + owed,
          label: tr("Valor del fondo = SOL disponible + lo que deben las tiendas", "Fund value = available SOL + what stores owe"),
          detail: `${sol(p.vaultBalance, lang)} + ${sol(owed, lang)} = ${sol(p.nav, lang)}`,
        },
        {
          ok: p.totalDeployed === snap.sumDue,
          label: tr("Lo colocado por el fondo = la suma de lo que debe cada línea (capital + comisión)", "What the fund lent = the sum owed by every line (principal + fee)"),
          detail: `${sol(p.totalDeployed, lang)} = ${sol(snap.sumPrincipal, lang)} + ${sol(snap.sumFees, lang)}`,
        },
        {
          ok: p.totalCollected === snap.sumRepaid,
          label: tr("Lo cobrado por el fondo = la suma de lo pagado por cada línea", "What the fund collected = the sum repaid by every line"),
          detail: sol(p.totalCollected, lang),
        },
        {
          ok: p.shareSupply === snap.holderShares,
          label: tr("Participaciones emitidas = la suma de las participaciones de todos los inversores", "Shares issued = the sum of every investor's shares"),
          detail: tr(
            `${(p.shareSupply / 1e6).toLocaleString("es-PE", { maximumFractionDigits: 6 })} en ${snap.holders} inversores`,
            `${(p.shareSupply / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 })} across ${snap.holders} investors`,
          ),
        },
      ]
    : [];
  const allOk = checks.length > 0 && checks.every((c) => c.ok);
  const { pool: poolKey } = (() => {
    try {
      return requireChainConfig();
    } catch {
      return { pool: null };
    }
  })();

  return (
    <>
      <PageTitle
        title={tr("Transparencia", "Transparency")}
        subtitle={tr(
          "Todo lo de esta página se lee en vivo de Solana, no de nuestra base de datos. Cualquiera puede comprobarlo en el Explorer.",
          "Everything on this page is read live from Solana, not from our database. Anyone can verify it on the Explorer.",
        )}
      />
      {error && <div className="mb-6"><Notice kind="error">{error}</Notice></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tr("Valor del fondo", "Fund value")} value={p ? sol(p.nav, lang) : "—"} hint={tr("SOL disponible + lo que deben las tiendas.", "Available SOL + what stores owe.")} />
        <Stat label={tr("SOL disponible", "Available SOL")} value={p ? sol(p.vaultBalance, lang) : "—"} hint={tr("En la bóveda del fondo ahora mismo.", "In the fund's vault right now.")} />
        <Stat label={tr("Comisiones generadas", "Fees earned")} value={snap ? sol(snap.sumFees, lang) : "—"} hint={tr("5 % de cada retiro de tienda; es la ganancia de los inversores.", "5% of every store draw; it is the investors' return.")} />
        <Stat
          label={tr("Líneas de crédito", "Credit lines")}
          value={snap ? `${snap.lines}` : "—"}
          hint={snap ? tr(`${snap.linesWithDebt} con deuda pendiente`, `${snap.linesWithDebt} with outstanding debt`) : undefined}
        />
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">{tr("¿Cuadran las cuentas?", "Do the numbers add up?")}</h2>
          {snap && (
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${allOk ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
              {allOk ? tr("✅ Todo cuadra", "✅ Everything adds up") : tr("❌ Hay diferencias", "❌ Mismatch found")}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {snap
            ? tr(
                `Comprobado al lamport (0,000000001 SOL) · ${snap.at.toLocaleTimeString("es-PE")} · se actualiza cada 30 s`,
                `Checked to the lamport (0.000000001 SOL) · ${snap.at.toLocaleTimeString("en-US")} · refreshes every 30 s`,
              )
            : tr("Leyendo Solana…", "Reading Solana…")}
        </p>
        <ul className="mt-4 space-y-3">
          {checks.map((c) => (
            <li key={c.label} className="flex gap-3 text-sm">
              <span aria-hidden>{c.ok ? "✅" : "❌"}</span>
              <span>
                <span className="text-slate-900">{c.label}</span>
                <span className="block text-xs tabular-nums text-slate-500">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-6">
        <h2 className="font-semibold text-slate-900">{tr("Reglas que aplica el programa", "Rules the program enforces")}</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600">
          <li>• {tr("Al invertir recibes participaciones = monto × participaciones existentes ÷ valor del fondo (redondeado a favor del fondo).", "When you invest you get shares = amount × existing shares ÷ fund value (rounded in the fund's favor).")}</li>
          <li>• {tr("Al retirar recibes participaciones × valor del fondo ÷ participaciones existentes, solo si hay SOL disponible.", "When you withdraw you get shares × fund value ÷ existing shares, only if SOL is available.")}</li>
          <li>• {tr("Cada retiro de una tienda paga una comisión del 5 % (redondeada hacia arriba).", "Every store draw pays a 5% fee (rounded up).")}</li>
          <li>• {tr("Cada venta verificada descuenta la alícuota de la tienda (8–10 %), sin pasar de lo que debe, y cada pago tiene un recibo único: no se puede contar dos veces.", "Every verified sale deducts the store's rate (8–10%), never more than it owes, and each payment has a unique receipt: it can't be counted twice.")}</li>
        </ul>
      </Card>

      {poolKey && (
        <Card className="mt-6">
          <h2 className="font-semibold text-slate-900">{tr("Compruébalo tú mismo", "Verify it yourself")}</h2>
          <ul className="mt-3 space-y-1 text-sm">
            {[
              [tr("Programa de Alícuota", "Alícuota program"), PROGRAM_ID.toBase58()],
              [tr("Cuenta del fondo", "Fund account"), poolKey.toBase58()],
              [tr("Bóveda (SOL del fondo)", "Vault (fund SOL)"), vaultPda(poolKey).toBase58()],
              [tr("Token de participación", "Share token"), sharesMintPda(poolKey).toBase58()],
            ].map(([label, addr]) => (
              <li key={addr}>
                <a className="text-teal-800 underline" href={explorerAddress(addr)} target="_blank" rel="noreferrer">
                  {label} ↗
                </a>
                <span className="ml-2 font-mono text-xs text-slate-400">{addr.slice(0, 8)}…</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            {tr(
              "Además, una auditoría completa reconstruye todo el historial de transacciones y comprueba cada depósito, retiro, comisión y venta (scripts/audit.mjs).",
              "A full audit also rebuilds the entire transaction history and checks every deposit, withdrawal, fee and sale (scripts/audit.mjs).",
            )}
          </p>
        </Card>
      )}
    </>
  );
}
