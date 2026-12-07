import type { CSSProperties } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { a4, examSheetLayout } from "./settings";
import styles from "./FmcScratchSheet.module.css";
import examStyles from "./ExamSheet.module.css";

const { width, height } = a4[examSheetLayout.orientation];
const paperStyle = {
  "--fmc-paper-width": `${width}mm`,
  "--fmc-paper-height": `${height}mm`,
  "--fmc-paper-margin": `${examSheetLayout.margin}mm`,
} as CSSProperties;

const maxMoves = 80;
const rules = ["time", "writing", "derive", "limit", "count", "notation"] as const;
const turns = [
  { labelKey: "fmc.exam.clockwise", suffix: "" },
  { labelKey: "fmc.exam.counterclockwise", suffix: "'" },
  { labelKey: "fmc.exam.halfTurn", suffix: "2" },
] as const;

function NotationTable({ caption, moves }: { caption: string; moves: string }) {
  const { t } = useI18n();
  return (
    <table className={examStyles.notationTable}>
      <caption>{caption}</caption>
      <tbody>
        {turns.map(({ labelKey, suffix }) => (
          <tr key={labelKey}>
            <th scope="row">{t(labelKey)}</th>
            {Array.from(moves, move => <td key={move}>{move}{suffix}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function WritingField({ label }: { label: string }) {
  return <div className={examStyles.writingField}>{label}<span aria-hidden="true" /></div>;
}

export function ExamSheet({ title, scramble, image }: { title: string; scramble: string; image: string }) {
  const { t, tf } = useI18n();
  return (
    <article className={`${styles.sheet} ${examStyles.examSheet}`} data-fmc-sheet data-mode="exam"
      data-orientation={examSheetLayout.orientation} style={paperStyle}>
      <header className={examStyles.examHeader}>
        <div className={examStyles.instructions}>
          <p className={examStyles.eventName}>{t("fmc.exam.event")}</p>
          <ul className={examStyles.rules}>
            {rules.map(rule => <li key={rule}>{tf(`fmc.exam.rule.${rule}`, { max: maxMoves })}</li>)}
          </ul>
          <NotationTable caption={t("fmc.exam.faceTurns")} moves="RUFLDB" />
          <NotationTable caption={t("fmc.exam.rotations")} moves="xyz" />
        </div>
        <div className={examStyles.details}>
          <h3 className={examStyles.title}>{title}</h3>
          <div className={examStyles.fields}>
            <WritingField label={t("fmc.exam.competitor")} />
            <WritingField label={t("profile.field.wcaId")} />
            <WritingField label={t("fmc.exam.registrantId")} />
          </div>
          <div className={examStyles.fields}>
            <p className={examStyles.gradingLabel}>{t("fmc.exam.grading")}</p>
            <div className={examStyles.gradingFields}>
              <WritingField label={t("fmc.exam.grader")} />
              <WritingField label={t("fmc.exam.result")} />
            </div>
          </div>
          <div className={examStyles.diagram}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="" width={396} height={296} />
          </div>
        </div>
      </header>
      <div className={examStyles.scramble}>
        <strong>{t("fmc.exam.scramble")}</strong>
        <p data-fmc-notation>{scramble}</p>
      </div>
      <section className={examStyles.answerGrid} data-fmc-exam-answers aria-label={t("fmc.exam.answers")}>
        {Array.from({ length: maxMoves }, (_, index) => <span key={index} aria-hidden="true" />)}
      </section>
    </article>
  );
}
