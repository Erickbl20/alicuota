"use client";

import { useEffect, useState } from "react";

/** Precio SOL/USD de CoinGecko (solo referencia para mostrar equivalencias). Se refresca cada minuto. */
export function useSolPrice() {
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd")
        .then((r) => r.json())
        .then((d) => alive && typeof d?.solana?.usd === "number" && setPrice(d.solana.usd))
        .catch(() => {});
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return price;
}
