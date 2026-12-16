"use client";

import { LuStar } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";

const PROFICIENCY_LABELS: Record<ProficiencyLevel, MessageKey> = {
  unknown: "algs.formulaPractice.proficiency.unknown", unskilled: "algs.formulaPractice.proficiency.unskilled",
  average: "algs.formulaPractice.proficiency.average", skilled: "algs.formulaPractice.proficiency.skilled", mastered: "algs.formulaPractice.proficiency.mastered",
};
const LEVELS = Object.keys(PROFICIENCY_LABELS) as ProficiencyLevel[];

export default function PracticeProficiency({ value, onChange, disabled }: { value?: ProficiencyLevel; onChange: (level: ProficiencyLevel) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return <div className="fp-proficiency" role="group" aria-label={t("algs.formulaPractice.proficiencyRemindTitle")}>
    <span className="fp-proficiency-current">{value ? t(PROFICIENCY_LABELS[value]) : t("algs.practiceHistoryStats.proficiency")}</span>
    <div className="fp-proficiency-scale">
      {LEVELS.map(level => {
        const label = t(PROFICIENCY_LABELS[level]);
        return <button key={level} type="button" disabled={disabled} aria-pressed={value === level} title={label} onClick={() => onChange(level)}>
          <LuStar aria-hidden /><span>{label}</span>
        </button>;
      })}
    </div>
  </div>;
}
