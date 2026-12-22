import Link from "next/link";
import { LuArrowRightLeft } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import styles from "./TrainingSwitch.module.css";

export type OneLookTab = "practice" | "free" | "study";

export function oneLookTab(value?: string | null): OneLookTab {
  return value === "free" || value === "study" ? value : "practice";
}

export default function TrainingSwitch({ to, tab }: { to: "base" | "one-look"; tab: OneLookTab }) {
  const { t } = useI18n();
  const href = to === "base"
    ? `/tools/solver/222?practice=base&from=${tab}`
    : tab === "practice" ? "/tools/one-look/222" : `/tools/one-look/222?tab=${tab}`;
  return <Link href={href} className={styles.switchLink}>
    <LuArrowRightLeft size={16} aria-hidden="true" />
    {t(to === "base" ? "look.baseTrainer" : "shell.route.tool-two-one-look")}
  </Link>;
}
