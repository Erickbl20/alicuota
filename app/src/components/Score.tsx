"use client";

import { useLang } from "@/i18n/client";
import { DECISION_LABEL, FACTOR_LABEL, type Decision } from "@/lib/data";

export function DecisionBadge({ decision }: { decision: Decision }) {
  const { lang } = useLang();
  const d = DECISION_LABEL[decision] ?? DECISION_LABEL.review;
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${d.cls}`}>{d.label[lang]}</span>;
}

export function scoreColor(score: number | null) {
  if (score === null) return "text-slate-400";
  if (score >= 80) return "text-emerald-700";
  if (score >= 50) return "text-amber-700";
  return "text-red-700";
}

/** Barras 0..1 de cada factor del puntaje. */
export function FactorBars({ factors }: { factors: Record<string, number> | null }) {
  const { lang } = useLang();
  if (!factors) return null;
  return (
    <ul className="space-y-2">
      {Object.entries(FACTOR_LABEL).map(([k, label]) => {
        const v = factors[k] ?? 0;
        return (
          <li key={k}>
            <div className="flex justify-between text-xs text-slate-600">
              <span>{label[lang]}</span>
              <span className="tabular-nums">{Math.round(v * 100)}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-700 ${v >= 0.66 ? "bg-emerald-500" : v >= 0.33 ? "bg-amber-400" : "bg-red-400"}`}
                style={{ width: `${Math.max(2, v * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
