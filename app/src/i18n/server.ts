import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLang, langFromAcceptLanguage, makeTr, type Lang } from "./shared";

/** Idioma de la peticion: cookie elegida por el usuario o, si no hay, el idioma del navegador. */
export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  return langFromAcceptLanguage((await headers()).get("accept-language"));
}

export async function getTr() {
  const lang = await getLang();
  return { lang, tr: makeTr(lang) };
}
