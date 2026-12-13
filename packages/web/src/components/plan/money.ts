import type { Lang } from "../../i18n";

/** Full amount with grouping, e.g. "61,700,000원" or "$1,250". */
export function formatMoney(amount: number, currency: string, lang: Lang): string {
  if (currency === "KRW" && lang === "ko") return `${amount.toLocaleString("ko-KR")}원`;
  return new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Short amount for headlines and axes, e.g. "6,170만 원", "1억 2,000만 원", "$1.3M". */
export function formatMoneyShort(amount: number, currency: string, lang: Lang): string {
  if (currency === "KRW" && lang === "ko") {
    const sign = amount < 0 ? "-" : "";
    const abs = Math.abs(amount);
    const eok = Math.floor(abs / 100_000_000);
    const man = Math.round((abs % 100_000_000) / 10_000);
    if (eok && man) return `${sign}${eok}억 ${man.toLocaleString("ko-KR")}만 원`;
    if (eok) return `${sign}${eok}억 원`;
    if (man) return `${sign}${man.toLocaleString("ko-KR")}만 원`;
    return `${sign}${abs.toLocaleString("ko-KR")}원`;
  }
  return new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(amount);
}

/** "2027-03" → "2027.03", or "27.03" when short. */
export const formatMonth = (month: string, short = false) =>
  short ? month.slice(2).replace("-", ".") : month.replace("-", ".");
