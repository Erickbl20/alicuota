"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { LANG_COOKIE, makeTr, type Lang, type Tr } from "./shared";

type Ctx = { lang: Lang; tr: Tr; setLang: (l: Lang) => void };

const LangContext = createContext<Ctx>({ lang: "es", tr: makeTr("es"), setLang: () => {} });

export function LangProvider({ initial, children }: { initial: Lang; children: React.ReactNode }) {
  const router = useRouter();
  const [lang, setLangState] = useState<Lang>(initial);

  const setLang = useCallback(
    (l: Lang) => {
      document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = l;
      setLangState(l);
      // Re-renderiza los componentes de servidor con el nuevo idioma.
      router.refresh();
    },
    [router],
  );

  const value = useMemo(() => ({ lang, tr: makeTr(lang), setLang }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

export function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label="Idioma / Language" className="flex overflow-hidden rounded-lg border border-slate-200 text-xs font-medium">
      {(["es", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => l !== lang && setLang(l)}
          aria-pressed={lang === l}
          className={`px-2.5 py-1.5 uppercase ${lang === l ? "bg-teal-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
