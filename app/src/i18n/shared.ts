export type Lang = "es" | "en";

export const LANGS: Lang[] = ["es", "en"];
export const LANG_COOKIE = "lang";

/** Devuelve el texto en el idioma activo: tr("Hola", "Hello"). */
export type Tr = <T>(es: T, en: T) => T;

export function makeTr(lang: Lang): Tr {
  return (es, en) => (lang === "en" ? en : es);
}

export function isLang(v: unknown): v is Lang {
  return v === "es" || v === "en";
}

/**
 * Elige idioma a partir del header Accept-Language del navegador.
 * Respeta el orden de preferencia (q): el primer idioma soportado gana; si ninguno, ingles.
 */
export function langFromAcceptLanguage(header: string | null | undefined): Lang {
  if (!header) return "es";
  const prefs = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number(q.split("=")[1]) || 0 : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of prefs) {
    const base = tag.split("-")[0];
    if (isLang(base)) return base;
  }
  return "en";
}

/** Locale para Intl segun idioma. */
export function intlLocale(lang: Lang): string {
  return lang === "en" ? "en-US" : "es-PE";
}
