"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_URL } from "@/lib/config";
import { LangProvider } from "@/i18n/client";
import type { Lang } from "@/i18n/shared";
import { ToastProvider } from "./Toast";

/**
 * Phantom, Solflare y demas wallets se detectan solas via Wallet Standard,
 * por eso la lista de adaptadores va vacia.
 */
export default function Providers({ children, lang }: { children: React.ReactNode; lang: Lang }) {
  return (
    <LangProvider initial={lang}>
    <ConnectionProvider endpoint={RPC_URL}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <ToastProvider>{children}</ToastProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
    </LangProvider>
  );
}
